#!/usr/bin/env bash

TIMED_OUT=124
KILLED=137

agent_runner() {
  echo "${AGENT_RUNNER:-$(factory .agents.ci_runner)}"
}

agent_model() {
  factory --arg runner "$(agent_runner)" '.agents.models[$runner] // ""'
}

agent_command() {
  case "$(agent_runner)" in
    claude) echo "claude" ;;
    codex) echo "codex" ;;
    cursor) echo "agent" ;;
  esac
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

ask_claude() {
  local seconds="$1" input="$2" model answer
  local -a options=(-p --output-format json --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*)")
  model="$(agent_model)"
  answer="$(run_with_timeout "$seconds" "$input" claude "${options[@]}" ${model:+--model "$model"})" || return $?
  jq -er 'select(.is_error == false) | .result' <<< "$answer"
}

ask_codex() {
  local seconds="$1" input="$2" model answer status
  model="$(agent_model)"
  answer="$(mktemp)"
  run_with_timeout "$seconds" "$input" \
    codex exec --sandbox read-only --output-last-message "$answer" ${model:+--model "$model"} - >&2
  status=$?
  [[ "$status" -eq 0 ]] && cat "$answer"
  rm -f "$answer"
  return "$status"
}

ask_cursor() {
  local seconds="$1" input="$2" model
  model="$(agent_model)"
  run_with_timeout "$seconds" /dev/null agent -p --output-format text ${model:+--model "$model"} "$(cat "$input")"
}

ask_agent() {
  local seconds="$1" input status
  input="$(mktemp)"
  cat > "$input"
  "ask_$(agent_runner)" "$seconds" "$input"
  status=$?
  rm -f "$input"
  return "$status"
}
