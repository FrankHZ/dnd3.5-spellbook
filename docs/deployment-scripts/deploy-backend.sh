#!/usr/bin/env bash
set -euo pipefail

REPO="${SPELLBOOK_REPO_DIR:-$HOME/dnd3.5-spellbook}"
TARGET="${SPELLBOOK_TARGET_DIR:-/opt/spellbook}"
DATA_DIR="$TARGET/data"
INCOMING_DATA_DIR="${SPELLBOOK_INCOMING_DATA_DIR:-$HOME/data}"

SERVICE="${SPELLBOOK_SERVICE:-spellbook-api}"
WORKSPACE="server"
ENV_FILE="${SPELLBOOK_ENV_FILE:-/etc/default/spellbook-api}"
GIT_REMOTE="${SPELLBOOK_DEPLOY_GIT_REMOTE:-origin}"
LOGICAL_REF="${SPELLBOOK_DEPLOY_LOGICAL_REF:-main}"
SMOKE_URL="${SPELLBOOK_SMOKE_URL:-http://127.0.0.1:3000/api/rulebooks}"
SMOKE_RETRIES="${SPELLBOOK_SMOKE_RETRIES:-5}"
SMOKE_DELAY_SECONDS="${SPELLBOOK_SMOKE_DELAY_SECONDS:-2}"

EXPECTED_COMMIT="${1:-${SPELLBOOK_DEPLOY_EXPECTED_SHA:-}}"
GITHUB_RUN_ID="${2:-${SPELLBOOK_BACKEND_GITHUB_RUN_ID:-}}"
GITHUB_RUN_ATTEMPT="${3:-${SPELLBOOK_BACKEND_GITHUB_RUN_ATTEMPT:-}}"
VERIFIED_COMMIT=""
VERIFIED_SHORT=""
VERIFIED_REF=""
declare -a VERIFIED_REFS=()

source "$(dirname -- "${BASH_SOURCE[0]}")/deployment-db.sh"

echo "==> Deploy backend ($(date -u))"

validate_nonnegative_integer() {
  local name="$1"
  local value="$2"

  case "$value" in
    ''|*[!0-9]*)
      echo "Invalid $name: $value" >&2
      return 1
      ;;
  esac
}

validate_optional_nonnegative_integer() {
  local name="$1"
  local value="$2"

  if [ -n "$value" ]; then
    validate_nonnegative_integer "$name" "$value"
  fi
}

normalize_remote_ref() {
  local ref="$1"

  case "$ref" in
    */HEAD)
      return 1
      ;;
    "$GIT_REMOTE"/*)
      printf '%s\n' "${ref#"$GIT_REMOTE/"}"
      ;;
    *)
      printf '%s\n' "$ref"
      ;;
  esac
}

select_verified_ref() {
  local ref normalized

  if [ -n "$LOGICAL_REF" ]; then
    for ref in "${VERIFIED_REFS[@]}"; do
      if [ "$ref" = "$GIT_REMOTE/$LOGICAL_REF" ]; then
        printf '%s\n' "$LOGICAL_REF"
        return 0
      fi
    done
  fi

  for ref in "${VERIFIED_REFS[@]}"; do
    if normalized="$(normalize_remote_ref "$ref")"; then
      printf '%s\n' "$normalized"
      return 0
    fi
  done

  printf '%s\n' "detached"
}

env_quote() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  value="${value//\$/\\\$}"
  value="${value//\`/\\\`}"
  printf '"%s"' "$value"
}

upsert_env_var() {
  local key="$1"
  local value="$2"
  local line tmp out
  line="$key=$(env_quote "$value")"
  tmp="$(mktemp)"
  out="$(mktemp)"

  if sudo test -f "$ENV_FILE"; then
    sudo cat "$ENV_FILE" > "$tmp" || return 1
  fi

  awk -v key="$key" -v line="$line" '
    index($0, key "=") == 1 { print line; done = 1; next }
    { print }
    END { if (!done) print line }
  ' "$tmp" > "$out" || return 1

  sudo install -m 640 -o root -g root "$out" "$ENV_FILE" || return 1
  rm -f "$tmp" "$out"
}

write_backend_metadata() {
  local deployed_at version_label

  deployed_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  version_label="$(node "$REPO/scripts/release-metadata.mjs" --label)" || return 1

  echo "==> Update backend version metadata in $ENV_FILE"
  upsert_env_var "SPELLBOOK_VERSION_LABEL" "$version_label" || return 1
  upsert_env_var "SPELLBOOK_BACKEND_COMMIT_SHA" "$VERIFIED_COMMIT" || return 1
  upsert_env_var "SPELLBOOK_BACKEND_SHORT_SHA" "$VERIFIED_SHORT" || return 1
  upsert_env_var "SPELLBOOK_BACKEND_REF" "$VERIFIED_REF" || return 1
  upsert_env_var "SPELLBOOK_BACKEND_DEPLOYED_AT" "$deployed_at" || return 1
  upsert_env_var "SPELLBOOK_BACKEND_GITHUB_RUN_ID" "$GITHUB_RUN_ID" || return 1
  upsert_env_var "SPELLBOOK_BACKEND_GITHUB_RUN_ATTEMPT" "$GITHUB_RUN_ATTEMPT"
}

run_runtime_deploy() {
  echo "==> Stop backend before code sync, DB backup, and DB swap"
  sudo systemctl stop "$SERVICE" || return 1

  echo "==> Sync verified code to $TARGET (preserve data/)"
  sudo mkdir -p "$TARGET" || return 1
  sudo rsync -a --delete --chown=spellbook:spellbook \
    --exclude 'data/' \
    "$REPO"/ \
    "$TARGET"/ || return 1

  ensure_data_dir || return 1
  activate_staged_databases || return 1
  write_backend_metadata || return 1

  echo "==> Restart service and smoke-test verified commit"
  restart_and_smoke "✅ Backend deploy OK"
}

if [[ ! "$EXPECTED_COMMIT" =~ ^[0-9a-fA-F]{40}$ ]]; then
  echo "deploy-backend.sh requires an explicit 40-character expected commit SHA" >&2
  exit 1
fi
EXPECTED_COMMIT="${EXPECTED_COMMIT,,}"

validate_optional_nonnegative_integer "GitHub run id" "$GITHUB_RUN_ID"
validate_optional_nonnegative_integer "GitHub run attempt" "$GITHUB_RUN_ATTEMPT"
validate_nonnegative_integer "SPELLBOOK_SMOKE_RETRIES" "$SMOKE_RETRIES"
validate_nonnegative_integer "SPELLBOOK_SMOKE_DELAY_SECONDS" "$SMOKE_DELAY_SECONDS"
if [ "$SMOKE_RETRIES" = "0" ]; then
  echo "SPELLBOOK_SMOKE_RETRIES must be greater than zero" >&2
  exit 1
fi

if ! command -v sqlite3 >/dev/null 2>&1 || ! sqlite3 --version >/dev/null 2>&1; then
  echo "sqlite3 is required for deployment integrity and schema validation" >&2
  exit 1
fi

prepare_deployment "$REPO" "$TARGET"
echo "==> Fetch and pin remote checkout to $EXPECTED_COMMIT"
cd "$REPO"
git fetch --prune "$GIT_REMOTE"
resolved_expected="$(git rev-parse "${EXPECTED_COMMIT}^{commit}")"
resolved_expected="${resolved_expected,,}"
if [ "$resolved_expected" != "$EXPECTED_COMMIT" ]; then
  echo "Expected commit resolved to a different object: $resolved_expected" >&2
  exit 1
fi

git reset --hard "$EXPECTED_COMMIT"
git clean -fd
VERIFIED_COMMIT="$(git rev-parse HEAD)"
VERIFIED_COMMIT="${VERIFIED_COMMIT,,}"
if [ "$VERIFIED_COMMIT" != "$EXPECTED_COMMIT" ]; then
  echo "Remote HEAD mismatch: expected $EXPECTED_COMMIT, got $VERIFIED_COMMIT" >&2
  exit 1
fi
VERIFIED_SHORT="$(git rev-parse --short=7 HEAD)"
mapfile -t VERIFIED_REFS < <(
  git branch -r --contains "$VERIFIED_COMMIT" --sort=refname --format='%(refname:short)'
)
VERIFIED_REF="$(select_verified_ref)"
echo "==> Verified deploy commit: $VERIFIED_COMMIT ($VERIFIED_REF)"

echo "==> Install deps"
NODE_MAX_OLD_SPACE_SIZE="${SPELLBOOK_NODE_MAX_OLD_SPACE_SIZE:-384}"
case "$NODE_MAX_OLD_SPACE_SIZE" in
  ''|*[!0-9]*)
    echo "Invalid SPELLBOOK_NODE_MAX_OLD_SPACE_SIZE: $NODE_MAX_OLD_SPACE_SIZE" >&2
    exit 1
    ;;
esac
export NODE_OPTIONS="${NODE_OPTIONS:-} --max-old-space-size=$NODE_MAX_OLD_SPACE_SIZE"
echo "==> Node max-old-space-size: ${NODE_MAX_OLD_SPACE_SIZE}MB"
(
  cache="$(mktemp -d "$HOME/.spellbook-npm.XXXXXXXX")"
  cache_id="$(stat -c '%d:%i' "$cache")"
  cleanup_cache() {
    if [ "$(realpath -e -- "$cache")" != "$cache" ] ||
       [ "$(stat -c '%d:%i' "$cache")" != "$cache_id" ] ||
       ! rm -rf --one-file-system -- "$cache"; then
      echo "WARNING: inspect deployment npm cache $cache" >&2
    fi
  }
  trap cleanup_cache EXIT
  export npm_config_cache="$cache" NPM_CONFIG_CACHE="$cache"
  npm ci

  echo "==> Prisma generate"
  npm run -w "$WORKSPACE" db:generate

  echo "==> Build"
  npm run build:contracts
  npm run check:contracts
  npm run -w "$WORKSPACE" build
)

ensure_data_dir
stage_databases

if ! run_runtime_deploy; then
  if ! restore_after_failure; then
    echo "Automatic DB rollback did not complete cleanly" >&2
  fi
  exit 1
fi

consume_uploads
