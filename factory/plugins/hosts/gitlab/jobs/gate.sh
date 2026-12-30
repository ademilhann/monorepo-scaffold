#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

export FACTORY_OUTPUT="${NOTES}/release.env" FACTORY_ENV="${NOTES}/gate.env" CHECK_WAIT_ATTEMPTS=1

is_waiting_for_a_person() {
  [[ "$(payload .object_attributes.action)" == "update" ]] || return 1
  local answer="${NOTES}/waits.env"
  FACTORY_OUTPUT="$answer" bash "${CI_SCRIPTS}/gate.sh" waits || return 1
  grep -qx 'waits=true' "$answer" 2> /dev/null
}

write_plan() {
  node "${JOBS_DIR}/../ship.mjs" "$FACTORY_OUTPUT" > ship.yml
}

if [[ -n "${UNIT:-}" ]]; then
  printf 'operation=%s\nunits=%s\n' "$OPERATION" "$UNIT" > "$FACTORY_OUTPUT"
  write_plan
  exit 0
fi

PR_NUMBER="$(merge_request_number)" || {
  echo "This event names no merge request." >&2
  exit 1
}
export PR_NUMBER
echo "PR_NUMBER=${PR_NUMBER}" > "$FACTORY_OUTPUT"
: > "$FACTORY_ENV"

if ! is_waiting_for_a_person; then
  bash "${CI_SCRIPTS}/gate.sh" decide || {
    grep -qx 'REFUSED=true' "$FACTORY_ENV" || bash "${CI_SCRIPTS}/gate.sh" broken
    exit 1
  }
fi
write_plan
