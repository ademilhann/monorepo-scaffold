#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"
. "${SCRIPT_DIR}/run.sh"

ROLE="${1:?role required}"
TIMEOUT="${ROLE_TIMEOUT:-$(factory '.ci.review.timeout_seconds // 600')}"
RUNS_CODE=" verifier challenger "
TURNS=60

unset CLAUDECODE
export AGENT_JOB="${AGENT_JOB:-$ROLE}"

role_text() {
  node "${FACTORY_ROOT}/factory/bin/role.mjs" "$ROLE"
}

answer_as_role() {
  if [[ "$RUNS_CODE" == *" ${ROLE} "* && "${ROLE_ACCESS:-}" != "read" ]]; then
    work_with_agent repair "" "$TURNS"
  else
    ask_agent "$TIMEOUT"
  fi
}

instructions="$(role_text)" || exit 1
if ! agent_available; then
  echo "the command of $(agent_runner) is not installed, so the role ${ROLE} cannot run in its own session" >&2
  exit 1
fi
{
  printf '%s\n\nEverything below is what you were asked to look at.\n\n' "$instructions"
  cat
} | answer_as_role
