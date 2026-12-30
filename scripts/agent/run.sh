#!/usr/bin/env bash

AGENT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
for part in "${AGENT_DIR}/../../factory/plugins/agents"/*/agent.sh "${AGENT_DIR}/../../factory/plugins/models"/*/model.sh; do
  # shellcheck source=/dev/null
  [ ! -f "$part" ] || . "$part"
done
. "${AGENT_DIR}/record.sh"

TIMED_OUT=124
KILLED=137
OUT_OF_MONEY=75
HARD="hard"

agent_job() {
  factory --arg job "${AGENT_JOB:-implement}" "(.agents.jobs[\$job] // .agents.role_jobs[\$job] // .agents.jobs.implement) | $1"
}

is_replaced() {
  [[ -n "${AGENT_RUNNER:-}" && "$AGENT_RUNNER" != "$(agent_job .tool)" ]]
}

agent_runner() {
  echo "${AGENT_RUNNER:-$(agent_job .tool)}"
}

agent_server() {
  is_replaced || agent_job .server
}

agent_model() {
  if is_replaced; then
    factory --arg runner "$AGENT_RUNNER" '.agents.models[$runner] // ""'
  elif [[ "${AGENT_LEVEL:-}" == "$HARD" ]]; then
    agent_job 'if .hard_model == "" then .model else .hard_model end'
  else
    agent_job .model
  fi
}

agent_max_usd() {
  is_replaced || agent_job .max_usd
}

agent_connect() {
  AGENT_OPTIONS=()
  AGENT_HELPERS=()
  [[ -n "$(agent_server)" ]] || return 0
  "$(agent_job .provider)_connect" "$(agent_runner)" "$(agent_job .address)" "$(agent_model)" "$(agent_job .context)"
}

agent_disconnect() {
  [[ "${#AGENT_HELPERS[@]}" -eq 0 ]] || kill "${AGENT_HELPERS[@]}" 2> /dev/null
}

agent_command() {
  factory --arg runner "$(agent_runner)" '.agents.commands[$runner] // ""'
}

agent_available() {
  local command
  command="$(agent_command)"
  [[ -n "$command" ]] && command -v "$command" > /dev/null
}

run_with_timeout() {
  local seconds="$1" input="$2" pid watchdog status
  shift 2
  "$@" < "$input" &
  pid=$!
  (sleep "$seconds" && kill -9 "$pid") > /dev/null 2>&1 &
  watchdog=$!
  wait "$pid" 2> /dev/null
  status=$?
  kill "$watchdog" > /dev/null 2>&1
  [[ "$status" -eq "$KILLED" ]] && return "$TIMED_OUT"
  return "$status"
}

outcome_of() {
  case "$1" in
    0) echo "done" ;;
    "$TIMED_OUT") echo "timeout" ;;
    *) echo "failed" ;;
  esac
}

run_agent() {
  local access="$1" status started="$SECONDS" input
  shift
  if ! has_money_left; then
    echo "::error::the agents have used up agents.monthly_usd for this month" >&2
    record_run "$access" 0 refused
    return "$OUT_OF_MONEY"
  fi
  input="$(mktemp)"
  AGENT_LOG="$(mktemp)"
  cat > "$input"
  export AGENT_UNATTENDED=1
  if agent_connect; then
    "$@" "$input"
    status=$?
  else
    status=1
  fi
  agent_disconnect
  record_run "$access" "$((SECONDS - started))" "$(outcome_of "$status")" "$AGENT_LOG"
  rm -f "$input" "$AGENT_LOG"
  return "$status"
}

ask_agent() {
  run_agent ask "$(agent_runner)_ask" "$1"
}

work_with_agent() {
  AGENT_FOLDER="$2" AGENT_TURNS="$3"
  run_agent "$1" call_worker "$1"
}

call_worker() {
  "$(agent_runner)_work" "$1" "$2" "$AGENT_FOLDER" "$AGENT_TURNS"
}
