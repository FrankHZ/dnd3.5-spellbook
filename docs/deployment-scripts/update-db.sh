#!/usr/bin/env bash
set -euo pipefail

INCOMING_DATA_DIR="${SPELLBOOK_INCOMING_DATA_DIR:-$HOME/data}"
DATA_DIR="${SPELLBOOK_TARGET_DIR:-/opt/spellbook/data}"
SERVICE="${SPELLBOOK_SERVICE:-spellbook-api}"
SMOKE_URL="${SPELLBOOK_SMOKE_URL:-http://127.0.0.1:3000/api/rulebooks}"
SMOKE_RETRIES="${SPELLBOOK_SMOKE_RETRIES:-5}"
SMOKE_DELAY_SECONDS="${SPELLBOOK_SMOKE_DELAY_SECONDS:-2}"

source "$(dirname -- "${BASH_SOURCE[0]}")/deployment-db.sh"

echo "==> DB update ($(date -u))"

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

validate_nonnegative_integer "SPELLBOOK_SMOKE_RETRIES" "$SMOKE_RETRIES"
validate_nonnegative_integer "SPELLBOOK_SMOKE_DELAY_SECONDS" "$SMOKE_DELAY_SECONDS"
if [ "$SMOKE_RETRIES" = "0" ]; then
  echo "SPELLBOOK_SMOKE_RETRIES must be greater than zero" >&2
  exit 1
fi

if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "sqlite3 is required for deployment integrity and schema validation" >&2
  exit 1
fi

prepare_deployment
ensure_data_dir
stage_databases

if [ "${#STAGED_PATHS[@]}" = "0" ]; then
  echo "==> No changed DBs to activate"
  consume_uploads
  exit 0
fi

echo "==> Stop backend before checkpoint, backup, and swap"
if ! sudo systemctl stop "$SERVICE"; then
  echo "Could not stop $SERVICE; no staged DB was activated" >&2
  exit 1
fi

if ! activate_staged_databases; then
  if ! restore_after_failure; then
    echo "Automatic DB rollback did not complete cleanly" >&2
  fi
  exit 1
fi

echo "==> Restart backend and smoke-test activated DBs"
if ! restart_and_smoke "✅ DB update complete"; then
  if ! restore_after_failure; then
    echo "Automatic DB rollback did not complete cleanly" >&2
  fi
  exit 1
fi

consume_uploads
