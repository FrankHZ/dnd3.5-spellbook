#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C

declare -a STAGED_PATHS=()
declare -a STAGED_TARGETS=()
declare -a STAGED_LABELS=()
declare -a STAGED_ROLES=()
declare -a BACKUP_PATHS=()
declare -a HAD_TARGETS=()
declare -a SWAPPED_TARGETS=()

RUN_STAMP="$(date -u +%Y%m%dT%H%M%SZ).$$"

# Common to the two entry points and the operator-only retention command.
# The single deployment account owns this lock. Never steal a stale lock.
begin_deployment() {
  local path
  for path in "$HOME" "$DATA_DIR" "$@"; do
    if [[ "$path" != /* || "$path" == / || "$path" == *[[:cntrl:]]* ||
          "$path" != "$(sudo realpath -m -- "$path")" ]]; then
      echo "Unsafe deployment directory: $path" >&2
      return 1
    fi
  done
  if [[ "$DATA_DIR" != /*/* || "$HOME/" == "$DATA_DIR/"* ]]; then
    echo "Unsafe data directory" >&2
    return 1
  fi
  (umask 077 && mkdir -- "$HOME/.spellbook-deploy.lock") || {
    echo "Deployment lock unavailable; check for a running operation" >&2
    return 1
  }
  trap finish_deployment EXIT
}

finish_deployment() {
  cleanup_staged_files
  rmdir -- "$HOME/.spellbook-deploy.lock" || echo "WARNING: deployment lock remains" >&2
}

prepare_deployment() {
  begin_deployment "$INCOMING_DATA_DIR" "$@"
  local path
  if (( $# == 2 )) && [[ "$1/" == "$2/"* || "$2/" == "$1/"* ]]; then
    echo "Checkout and runtime must be separate" >&2
    return 1
  fi
  for path in "$DATA_DIR" "$@"; do
    if [[ "$path" != /*/* || "$INCOMING_DATA_DIR" != /*/* ||
          "$INCOMING_DATA_DIR/" == "$path/"* || "$path/" == "$INCOMING_DATA_DIR/"* ||
          "$HOME/" == "$INCOMING_DATA_DIR/"* || "$HOME/" == "$path/"* ]]; then
      echo "Unsafe or overlapping deployment directories" >&2
      return 1
    fi
  done
  echo "==> DB run: $RUN_STAMP"
}

ensure_data_dir() {
  sudo mkdir -p "$DATA_DIR" || return 1
  sudo chown spellbook:spellbook "$DATA_DIR" || return 1
  sudo chmod 750 "$DATA_DIR" || return 1
}

# Compare inode and nanosecond times as well as the bytes used for staging.
# A rename changes ctime, so check that part only before claiming the file.
file_identity() {
  local metadata
  metadata="$(sudo bash -c '
    [[ -f "$1" && ! -L "$1" ]] || exit 1
    for sidecar in "$1"-{wal,shm,journal} "$2"-{wal,shm,journal}; do
      if [ -e "$sidecar" ] || [ -L "$sidecar" ]; then exit 1; fi
    done
    stat -c "%h:%d:%i:%s:%y@%z" -- "$1"
  ' _ "$1" "${2:-$1}")" || return 1
  [[ "$metadata" == 1:* ]] || return 1
  printf '%s\n' "${metadata//[ +]/}"
}

# Claim first, then unlink only the checked object in a private directory.
# Even a replacement racing the rename must survive. Never overwrite a new upload.
remove_checked_file() {
  local file="$1" identity="$2" hash="$3" hold claimed after
  shift 3
  [ "$(file_identity "$file")" = "$identity" ] || return 1
  hold="$("$@" mktemp -d "${file%/*}/.spellbook-hold.XXXXXXXX")" || return 1
  claimed="$hold/${file##*/}"
  if ! "$@" mv -T -- "$file" "$claimed"; then
    "$@" rmdir "$hold"
    return 1
  fi
  if after="$(file_identity "$claimed" "$file")" && [ "${after%@*}" = "${identity%@*}" ] &&
     { [ -z "$hash" ] || [ "$(sha256_or_empty "$claimed")" = "$hash" ]; } &&
     [ "$(file_identity "$claimed" "$file")" = "$after" ]; then
    "$@" rm -- "$claimed" && "$@" rmdir "$hold" && return 0
  else
    "$@" mv -nT -- "$claimed" "$file" && "$@" rmdir "$hold" && return 1
  fi
  echo "WARNING: inspect retained file at $claimed" >&2
  return 1
}

declare -a UPLOADS=() UPLOAD_IDS=() UPLOAD_HASHES=()

consume_uploads() {
  local i file
  for i in "${!UPLOADS[@]}"; do
    file="${UPLOADS[$i]}"
    if [ "$(realpath -e -- "$INCOMING_DATA_DIR")" = "$INCOMING_DATA_DIR" ] &&
       [ "$(stat -c '%d:%i' -- "$INCOMING_DATA_DIR")" = "$INCOMING_ID" ] &&
       remove_checked_file "$file" "${UPLOAD_IDS[$i]}" "${UPLOAD_HASHES[$i]}"; then
      echo "==> Consumed upload: $file"
    else
      echo "WARNING: upload changed or cleanup failed; inspect $file before redeploying" >&2
    fi
  done
}

sha256_or_empty() {
  local file="$1"
  if sudo test -f "$file"; then
    sudo sha256sum "$file" | awk '{print $1}'
  else
    echo ""
  fi
}

required_tables_for_role() {
  local role="$1"

  case "$role" in
    rules)
      printf '%s\n' dnd_spell dnd_rulebook dnd_characterclass dnd_domain
      ;;
    content)
      printf '%s\n' SpellContent RulebookContent RulesContentBuild SpellSearchIndexState SpellSearchDocument
      ;;
    app-state)
      printf '%s\n' User FavoriteSpell SpellNote _prisma_migrations
      ;;
    *)
      echo "Unknown SQLite role: $role" >&2
      return 1
      ;;
  esac
}

validate_sqlite_db() {
  local file="$1"
  local role="$2"
  local label="$3"
  local integrity table present

  integrity="$(sudo sqlite3 -readonly "$file" 'PRAGMA integrity_check;')" || {
    echo "$label failed SQLite integrity validation: $file" >&2
    return 1
  }
  if [ "$integrity" != "ok" ]; then
    echo "$label failed SQLite integrity validation: $integrity" >&2
    return 1
  fi

  while IFS= read -r table; do
    present="$(sudo sqlite3 -readonly "$file" "SELECT count(*) FROM sqlite_schema WHERE type IN ('table', 'view') AND name = '$table';")" || return 1
    if [ "$present" != "1" ]; then
      echo "$label is missing required table: $table" >&2
      return 1
    fi
  done < <(required_tables_for_role "$role")
}

cleanup_staged_files() {
  local i staged
  for i in "${!STAGED_PATHS[@]}"; do
    if [ "${SWAPPED_TARGETS[$i]}" = 1 ]; then continue; fi
    staged="${STAGED_PATHS[$i]}"
    sudo rm -f "$staged" || echo "WARNING: inspect staging at $staged" >&2
  done
}

stage_database() {
  local incoming="$1"
  local target="$2"
  local label="$3"
  local role="$4"
  local incoming_hash target_hash staged identity

  if [ -L "$incoming" ] || ! sudo bash -c '
    [[ ! -L "$1" && ( ! -e "$1" || ( -f "$1" && "$(stat -c %h "$1")" == 1 ) ) ]]
  ' _ "$target"; then
    echo "$label: unsafe database path" >&2
    return 1
  fi

  if [ ! -f "$incoming" ]; then
    echo "==> $label: no incoming file at $incoming (skip)"
    return 0
  fi

  if ! identity="$(file_identity "$incoming")"; then
    echo "$label: unsafe upload or SQLite sidecars; check links and checkpoint before upload" >&2
    return 1
  fi

  incoming_hash="$(sha256_or_empty "$incoming")"
  target_hash="$(sha256_or_empty "$target")"
  if [ -z "$incoming_hash" ] || [ "$(file_identity "$incoming")" != "$identity" ]; then
    echo "$label: incoming file changed" >&2
    return 1
  fi
  if [ "$role" != app-state ]; then
    UPLOADS+=("$incoming")
    UPLOAD_IDS+=("$identity")
    UPLOAD_HASHES+=("$incoming_hash")
  fi
  if [ "$incoming_hash" = "$target_hash" ]; then
    echo "==> $label: unchanged (skip)"
    return 0
  fi

  staged="${target}.incoming.${RUN_STAMP}.${#STAGED_PATHS[@]}"
  echo "==> $label: stage and validate incoming DB"
  if ! sudo bash -c 'for path in "$1"{,-wal,-shm,-journal}; do
    [[ ! -e "$path" && ! -L "$path" ]] || exit 1
  done' _ "$staged"; then
    echo "$label: staging collision" >&2
    return 1
  fi
  sudo cp -T -- "$incoming" "$staged"
  if [ "$(sha256_or_empty "$staged")" != "$incoming_hash" ] || [ "$(file_identity "$incoming")" != "$identity" ]; then
    echo "$label: upload changed during staging" >&2
    sudo rm -f "$staged"
    return 1
  fi
  sudo chown spellbook:spellbook "$staged"
  sudo chmod 640 "$staged"

  if ! validate_sqlite_db "$staged" "$role" "$label"; then
    sudo rm -f "$staged" || echo "WARNING: inspect staging at $staged" >&2
    return 1
  fi

  STAGED_PATHS+=("$staged")
  STAGED_TARGETS+=("$target")
  STAGED_LABELS+=("$label")
  STAGED_ROLES+=("$role")
  BACKUP_PATHS+=("")
  HAD_TARGETS+=("0")
  SWAPPED_TARGETS+=("0")
}

checkpoint_active_db() {
  local target="$1"
  local role="$2"
  local label="$3"
  local checkpoint busy

  checkpoint="$(sudo sqlite3 "$target" 'PRAGMA wal_checkpoint(TRUNCATE);')" || {
    echo "$label WAL checkpoint failed" >&2
    return 1
  }
  busy="${checkpoint%%|*}"
  if [ "$busy" != "0" ]; then
    echo "$label WAL checkpoint remained busy: $checkpoint" >&2
    return 1
  fi

  validate_sqlite_db "$target" "$role" "$label active DB"
}

activate_staged_databases() {
  local i staged target label role backup

  for ((i = 0; i < ${#STAGED_PATHS[@]}; i++)); do
    staged="${STAGED_PATHS[$i]}"
    target="${STAGED_TARGETS[$i]}"
    label="${STAGED_LABELS[$i]}"
    role="${STAGED_ROLES[$i]}"

    if sudo test -f "$target"; then
      checkpoint_active_db "$target" "$role" "$label" || return 1
      backup="${target}.bak.${RUN_STAMP}"
      echo "    backing up checkpointed $label -> $backup"
      if sudo test -e "$backup" || sudo test -L "$backup"; then
        echo "Backup already exists: $backup" >&2
        return 1
      fi
      sudo cp -aT "$target" "$backup" || return 1
      BACKUP_PATHS[$i]="$backup"
      HAD_TARGETS[$i]="1"
    fi

    sudo rm -f "${target}-wal" "${target}-shm" || return 1
    sudo mv -f "$staged" "$target" || return 1
    SWAPPED_TARGETS[$i]="1"
    echo "    activated -> $target"
  done
}

rollback_databases() {
  local status=0
  local i target label backup

  for ((i = ${#STAGED_PATHS[@]} - 1; i >= 0; i--)); do
    if [ "${SWAPPED_TARGETS[$i]}" != "1" ]; then
      continue
    fi

    target="${STAGED_TARGETS[$i]}"
    label="${STAGED_LABELS[$i]}"
    backup="${BACKUP_PATHS[$i]}"
    echo "    restoring prior $label"
    sudo rm -f "${target}-wal" "${target}-shm" || status=1

    if [ "${HAD_TARGETS[$i]}" = "1" ]; then
      sudo cp -a "$backup" "$target" || status=1
      sudo chown spellbook:spellbook "$target" || status=1
      sudo chmod 640 "$target" || status=1
    else
      sudo rm -f "$target" || status=1
    fi
  done

  return "$status"
}

restart_and_smoke() {
  local success_message="$1"
  local attempt smoke_error=""

  sudo systemctl restart "$SERVICE" || return 1
  sudo systemctl status "$SERVICE" --no-pager || return 1

  for ((attempt = 1; attempt <= SMOKE_RETRIES; attempt++)); do
    if smoke_error="$(curl -fsS "$SMOKE_URL" 2>&1 >/dev/null)"; then
      echo "$success_message"
      return 0
    fi

    echo "    smoke attempt $attempt failed; retrying..."
    if [ "$attempt" -lt "$SMOKE_RETRIES" ]; then
      sleep "$SMOKE_DELAY_SECONDS"
    fi
  done

  echo "Smoke test failed after $SMOKE_RETRIES attempt(s)" >&2
  if [ -n "$smoke_error" ]; then
    echo "$smoke_error" >&2
  fi
  return 1
}

restore_after_failure() {
  echo "==> Activation failed; restore prior DBs" >&2
  if ! sudo systemctl stop "$SERVICE"; then
    echo "Could not stop $SERVICE safely for DB rollback" >&2
    return 1
  fi
  if ! rollback_databases; then
    echo "DB rollback was incomplete; leaving $SERVICE stopped" >&2
    return 1
  fi
  restart_and_smoke "==> Prior DBs restored and backend is healthy"
}

stage_databases() {
  local content="$INCOMING_DATA_DIR/content.sqlite"
  if [[ -e "$INCOMING_DATA_DIR" || -L "$INCOMING_DATA_DIR" ]]; then
    if [[ ! -d "$INCOMING_DATA_DIR" || "$(realpath -e -- "$INCOMING_DATA_DIR")" != "$INCOMING_DATA_DIR" ]]; then
      echo "Unsafe incoming directory" >&2
      return 1
    fi
    INCOMING_ID="$(stat -c '%d:%i' -- "$INCOMING_DATA_DIR")"
  else
    echo "==> No incoming directory"
    return 0
  fi
  if [[ -e "$content" && -e "$INCOMING_DATA_DIR/app.db" ]]; then
    echo "Ambiguous content uploads: isolate content.sqlite and legacy app.db" >&2
    return 1
  fi
  if [ ! -e "$content" ] && [ ! -L "$content" ]; then
    content="$INCOMING_DATA_DIR/app.db"
  fi
  stage_database "$INCOMING_DATA_DIR/spellbook.db" "$DATA_DIR/spellbook.db" "RULES DB" rules
  stage_database "$content" "$DATA_DIR/content.sqlite" "CONTENT DB" content
  stage_database "$INCOMING_DATA_DIR/app-state.sqlite" "$DATA_DIR/app-state.sqlite" "APP-STATE DB" app-state
}

# Only an operator who verified the releases can select individual preview tokens.
# Filename order is UTC, never mtime (cp -a preserves old times) or PID order.
retain_backups() {
  if (( $# < 4 )) || ! [[ $1 == preview && $# == 4 || $1 == apply-accepted && $# -gt 4 ]]; then
    echo "Usage: bash deployment-db.sh preview|apply-accepted CURRENT GOOD_RULES GOOD_CONTENT [TOKEN ...]" >&2
    return 1
  fi
  local mode=$1 current=$2 rules=$3 content=$4
  shift 4
  local names name role stamp utc id token pair=""
  local -A files=() protected=() last=() seconds=() eligible=()
  DATA_DIR="${SPELLBOOK_TARGET_DIR:-/opt/spellbook/data}"
  begin_deployment
  if [[ "$DATA_DIR" != */data ]] || ! sudo test -d "$DATA_DIR"; then
    echo "Expected the runtime data directory" >&2
    return 1
  fi
  names="$(sudo find "$DATA_DIR" -mindepth 1 -maxdepth 1 -regextype posix-extended \
    -type f -links 1 -regex '.*/(spellbook\.db|content\.sqlite)\.bak\.[0-9]{8}T[0-9]{6}Z(\.[1-9][0-9]{0,6})?' \
    -printf '%f\n' | sort -r)" || return 1
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    role=${name%.bak.*}
    stamp=${name##*.bak.}
    utc=${stamp%%.*}
    [[ "$(date -u -d "${utc:0:8} ${utc:9:2}:${utc:11:2}:${utc:13:2}" +%Y%m%dT%H%M%SZ 2>/dev/null)" == "$utc" ]] || continue
    id="$(file_identity "$DATA_DIR/$name")" || {
      echo "Skip unsafe backup: $name" >&2
      continue
    }
    files[$name]="$id"
    if [[ ${last[$role]:-} != "$utc" ]]; then
      last[$role]=$utc
      seconds[$role]=$(( ${seconds[$role]:-0} + 1 ))
    fi
    if (( seconds[$role] <= 2 )) || [[ "$stamp" == "$current" ]]; then
      protected[$name]=1
    fi
    if [[ -n ${files[spellbook.db.bak.$stamp]:-} && -n ${files[content.sqlite.bak.$stamp]:-} && "$utc" > "$pair" ]]; then
      pair=$utc
    fi
  done <<< "$names"

  # The latest matching run may itself be unaccepted. Require the last
  # known-good pair separately, including historical runs spanning two seconds.
  for stamp in "$current" "$rules" "$content"; do
    [[ "$stamp" == active || "$stamp" =~ ^[0-9]{8}T[0-9]{6}Z(\.[1-9][0-9]{0,6})?$ ]] || return 1
  done
  if [[ -z ${files[spellbook.db.bak.$current]:-} && -z ${files[content.sqlite.bak.$current]:-} ||
        "$rules" == active && "$content" == active ]]; then
    echo "Missing current rollback or verified pair; retain backups" >&2
    return 1
  fi
  for role in spellbook.db content.sqlite; do
    stamp=$rules
    if [[ "$role" == content.sqlite ]]; then stamp=$content; fi
    if ! sudo test -f "$DATA_DIR/$role" || sudo test -L "$DATA_DIR/$role"; then
      echo "Missing or unsafe runtime DB: $role" >&2
      return 1
    fi
    if [[ "$stamp" == active && -z ${last[$role]:-} ]]; then continue; fi
    if [[ -z ${files[$role.bak.$stamp]:-} ]]; then
      echo "Missing verified backup for $role" >&2
      return 1
    fi
    protected[$role.bak.$stamp]=1
  done
  for name in "${!files[@]}"; do
    stamp=${name##*.bak.}
    if [[ -n ${protected[$name]:-} || ${stamp%%.*} == "$pair" ]]; then
      echo "Keep $name"
    else
      token="$name@${files[$name]}"
      eligible[$token]=1
      echo "Review $token"
    fi
  done
  [[ "$mode" == preview ]] && return 0
  for token in "$@"; do
    if ! [[ "$token" =~ ^[a-z0-9.TZ@:-]+$ && -n ${eligible[$token]:-} ]]; then
      echo "Refusing unknown, stale or protected backup token" >&2
      return 1
    fi
    unset 'eligible[$token]'
  done
  for token in "$@"; do
    name=${token%%@*}
    if ! remove_checked_file "$DATA_DIR/$name" "${files[$name]}" "" sudo; then
      echo "WARNING: retention stopped at $name; inspect and preview again" >&2
      return 1
    fi
    echo "Removed accepted backup $name"
  done
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  retain_backups "$@"
fi
