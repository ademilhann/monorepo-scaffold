#!/usr/bin/env bash

claude_ask() {
  local seconds="$1" input="$2" model limit
  local -a options=(-p --strict-mcp-config --output-format json --allowedTools "Read,Grep,Glob,Bash(git diff:*),Bash(git log:*),Bash(git show:*)")
  model="$(agent_model)"
  limit="$(agent_max_usd)"
  run_with_timeout "$seconds" "$input" claude "${options[@]}" ${model:+--model "$model"} ${limit:+--max-budget-usd "$limit"} > "$AGENT_LOG" || return $?
  jq -er 'select(.is_error == false) | .result' "$AGENT_LOG"
}

claude_rights() {
  local local_git="Bash(git add:*),Bash(git commit:*),Bash(git status:*),Bash(git diff:*),Bash(git log:*),Bash(git show:*)"
  local build="Bash(make:*),Bash(npm:*),Bash(npx:*),Bash(node:*),Bash(mvn:*),Bash(go:*),Bash(python:*),Bash(cd:*)"
  local never="Bash(git push --force:*),Bash(git push -f:*),Bash(git reset --hard:*),Bash(rm -rf:*),Bash(sudo:*),Bash(chmod:*),Bash(chown:*)"
  case "$1" in
    analyse) CLAUDE_ALLOWED="Read,Grep,Glob,Write" CLAUDE_DENIED="Bash,Edit" ;;
    repair)
      CLAUDE_ALLOWED="Read,Write,Edit,Glob,Grep,${build},${local_git}"
      CLAUDE_DENIED="${never},Bash(git push:*),Bash(gh:*),Bash(curl:*),Bash(wget:*)" ;;
    *) CLAUDE_ALLOWED="Bash,Read,Write,Edit,Glob,Grep,WebSearch,WebFetch" CLAUDE_DENIED="$never" ;;
  esac
}

claude_work() {
  local access="$1" input="$2" folder="$3" turns="$4" model limit status
  model="$(agent_model)"
  limit="$(agent_max_usd)"
  claude_rights "$access"
  claude -p --strict-mcp-config --output-format json ${model:+--model "$model"} ${limit:+--max-budget-usd "$limit"} --max-turns "$turns" ${folder:+--add-dir "$folder"} \
    --allowedTools "$CLAUDE_ALLOWED" --disallowedTools "$CLAUDE_DENIED" < "$input" > "$AGENT_LOG"
  status=$?
  jq -r '.result // .subtype // empty' "$AGENT_LOG" 2> /dev/null || cat "$AGENT_LOG"
  return "$status"
}

claude_usage() {
  jq -s 'flatten | map(select(.type == "result")) | last | select(. != null) | {
    turns: .num_turns, usd: .total_cost_usd,
    tokens: (.usage | {input: ((.input_tokens // 0) + (.cache_creation_input_tokens // 0) + (.cache_read_input_tokens // 0)),
      cached: (.cache_read_input_tokens // 0), output: (.output_tokens // 0)}),
    stopped_by: {error_max_budget_usd: "budget", error_max_turns: "turns"}[.subtype // ""]}' "$1"
}
