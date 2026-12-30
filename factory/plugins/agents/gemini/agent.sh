#!/usr/bin/env bash

GEMINI_POLICIES="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/policies"

gemini_ask() {
  local seconds="$1" input="$2" model
  model="$(agent_model)"
  run_with_timeout "$seconds" "$input" env GEMINI_CLI_TRUST_WORKSPACE=true gemini --approval-mode default --allowed-mcp-server-names=none --policy "${GEMINI_POLICIES}/ask.toml" \
    --output-format json ${model:+--model "$model"} > "$AGENT_LOG" || return $?
  jq -er .response "$AGENT_LOG"
}

gemini_work() {
  local access="$1" input="$2" folder="$3" model mode="auto_edit" status
  model="$(agent_model)"
  [[ "$access" == "develop" ]] && mode="yolo"
  GEMINI_CLI_TRUST_WORKSPACE=true gemini --approval-mode "$mode" --allowed-mcp-server-names=none --policy "${GEMINI_POLICIES}/${access}.toml" \
    --output-format json ${folder:+--include-directories "$folder"} ${model:+--model "$model"} < "$input" > "$AGENT_LOG"
  status=$?
  jq -r '.response // .error.message // empty' "$AGENT_LOG" 2> /dev/null || cat "$AGENT_LOG"
  return "$status"
}

gemini_usage() {
  jq '[.stats.models[]?.tokens] | select(length > 0) | {
    tokens: {input: (map(.prompt // 0) | add), cached: (map(.cached // 0) | add), output: (map((.candidates // 0) + (.thoughts // 0)) | add)}}' "$1"
}
