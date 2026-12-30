#!/usr/bin/env bash

codex_ask() {
  local seconds="$1" input="$2" model answer status
  model="$(agent_model)"
  answer="$(mktemp)"
  run_with_timeout "$seconds" "$input" \
    codex exec --json ${AGENT_OPTIONS[@]+"${AGENT_OPTIONS[@]}"} --sandbox read-only --output-last-message "$answer" ${model:+--model "$model"} - > "$AGENT_LOG"
  status=$?
  [[ "$status" -eq 0 ]] && cat "$answer"
  rm -f "$answer"
  return "$status"
}

codex_work() {
  local access="$1" input="$2" folder="$3" model sandbox="workspace-write" status answer
  model="$(agent_model)"
  [[ "$access" == "develop" ]] && sandbox="danger-full-access"
  answer="$(mktemp)"
  codex exec --json ${AGENT_OPTIONS[@]+"${AGENT_OPTIONS[@]}"} --sandbox "$sandbox" --output-last-message "$answer" \
    ${folder:+--add-dir "$folder"} ${model:+--model "$model"} - < "$input" > "$AGENT_LOG"
  status=$?
  [[ "$status" -eq 0 ]] || cat "$AGENT_LOG"
  cat "$answer"
  rm -f "$answer"
  return "$status"
}

codex_usage() {
  jq -s 'map(select(.type == "turn.completed") | .usage) | select(length > 0) | {
    tokens: {input: (map(.input_tokens // 0) | add), cached: (map(.cached_input_tokens // 0) | add), output: (map(.output_tokens // 0) | add)}}' "$1"
}
