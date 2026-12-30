#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"
. "${SCRIPT_DIR}/../host/host.sh"
. "${SCRIPT_DIR}/run.sh"

STARTED="${RUNNER_TEMP:-/tmp}/agent-started.json"

start_job() {
  local access="$1"
  if ! has_money_left; then
    echo "::error::the agents have used up agents.monthly_usd for this month, so ${AGENT_JOB} does not run"
    record_run "$access" 0 refused
    return 1
  fi
  jq -n --arg access "$access" --arg level "${AGENT_LEVEL:-normal}" '{at: now, access: $access, level: $level}' > "$STARTED"
  put way "$(agent_job .way)"
  put model "$(agent_model)"
  put max_usd "$(agent_max_usd)"
}

finish_job() {
  local outcome="failed" seconds
  [[ "$1" != "success" ]] || outcome="done"
  seconds="$(jq '(now - .at) | floor' "$STARTED")" || return 0
  AGENT_LEVEL="$(jq -r .level "$STARTED")"
  record_run "$(jq -r .access "$STARTED")" "$seconds" "$outcome" "$2"
}

case "${1:-}" in
  start) start_job "${2:?access required}" ;;
  finish) finish_job "${2:?outcome required}" "${3:-}" ;;
  *)
    echo "usage: job.sh start <access> | finish <outcome> [<log>]" >&2
    exit 2 ;;
esac
