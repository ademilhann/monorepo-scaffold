#!/usr/bin/env bash

AGENT_RECORDS="${AGENT_RECORDS:-${RUNNER_TEMP:+${RUNNER_TEMP}/agent-records}}"
RECORDS_BRANCH="agent-runs"
RECORDS_REF="refs/remotes/origin/${RECORDS_BRANCH}"
NO_USAGE='{}'

fetch_records() {
  git fetch --quiet --no-tags origin "+refs/heads/${RECORDS_BRANCH}:${RECORDS_REF}" 2> /dev/null
  git rev-parse --quiet --verify "$RECORDS_REF" > /dev/null
}

has_money_left() {
  local limit totals
  limit="$(factory .agents.monthly_usd)"
  [[ -n "$limit" && -n "$AGENT_RECORDS" ]] || return 0
  fetch_records || return 0
  totals="$(git cat-file -p "${RECORDS_REF}:totals/$(date -u +%Y-%m).json" 2> /dev/null)" || return 0
  jq -e --argjson limit "$limit" '.usd < $limit' <<< "$totals" > /dev/null
}

usage_in() {
  local reader usage
  reader="$(agent_runner)_usage"
  if [[ ! -s "${1:-}" ]] || ! declare -F "$reader" > /dev/null; then
    echo "$NO_USAGE"
    return
  fi
  usage="$("$reader" "$1" 2> /dev/null | jq -ce 'select(type == "object")' 2> /dev/null)" || usage="$NO_USAGE"
  echo "$usage"
}

pull_number() {
  if [[ -z "${PR_NUMBER:-}" && -f "${GITHUB_EVENT_PATH:-}" ]]; then
    jq -r '.pull_request.number // .issue.number // empty' "$GITHUB_EVENT_PATH"
  else
    echo "${PR_NUMBER:-}"
  fi
}

record_run() {
  local access="$1" seconds="$2" outcome="$3" log="${4:-}" name="${AGENT_JOB:-implement}"
  [[ -n "$AGENT_RECORDS" ]] || return 0
  mkdir -p "$AGENT_RECORDS"
  jq -nc --arg job "$name" --arg tool "$(agent_runner)" --arg model "$(agent_model)" --arg server "$(agent_server)" \
    --arg level "${AGENT_LEVEL:-normal}" --arg access "$access" --arg number "$(pull_number)" --argjson seconds "$seconds" \
    --arg outcome "$outcome" --argjson usage "$(usage_in "$log")" --argjson prices "$(factory '.agents.prices | tojson')" '
    def priced($price): ((.input - (.cached // 0)) * $price.input + (.cached // 0) * ($price.cached // $price.input) + .output * $price.output) / 1000000;
    ($usage.tokens // null) as $tokens
    | (if $server != "" then {usd: 0, usd_from: "own server"}
       elif $usage.usd != null then {usd: $usage.usd, usd_from: "tool"}
       elif $tokens != null and $prices[$model] != null then {usd: ($tokens | priced($prices[$model])), usd_from: "prices"}
       elif $outcome == "refused" then {usd: 0, usd_from: "tool"}
       else {usd: null, usd_from: null} end) as $cost
    | {contract: 1, job: $job, tool: $tool, model: $model, server: $server, level: $level, access: $access,
       number: ($number | tonumber? // null), seconds: $seconds, turns: ($usage.turns // null), tokens: $tokens,
       outcome: ($usage.stopped_by // $outcome)} + $cost' >> "${AGENT_RECORDS}/${name}.jsonl"
}
