#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"
. "${SCRIPT_DIR}/record.sh"

MONTH="$(date -u +%Y-%m)"
PUSH_ATTEMPTS=5
LINES_LIMIT=50
CLEAN='
  def text: if type == "string" then gsub("[^A-Za-z0-9._:/ -]"; "") | .[:80] else null end;
  def amount($most): if type == "number" and . >= 0 and . <= $most then . else null end;
  def whole($most): amount($most) | if . == null then null else floor end;
  fromjson? | select(type == "object")
  | {contract: 1, id: $id, time: $time, job: (.job | text), tool: (.tool | text), model: (.model | text), server: (.server | text),
     level: (.level | text), access: (.access | text), number: (.number | whole(1e9)), run: $run,
     seconds: (.seconds | whole(1e6)), turns: (.turns | whole(1e5)),
     tokens: (if (.tokens | type) == "object" then .tokens | {input: (.input | whole(1e12)), cached: (.cached | whole(1e12)), output: (.output | whole(1e12))} else null end),
     usd: (.usd | amount(10000)), usd_from: (.usd_from | text), outcome: (.outcome | text)}'

store() {
  git update-index --add --cacheinfo "100644,$(git hash-object -w "$1"),$2"
}

is_kept() {
  git cat-file -e "${RECORDS_REF}:$1" 2> /dev/null
}

add_records() {
  local folder="$1" prefix="$2" work="$3" file line id place count=0
  : > "${work}/new.jsonl"
  while IFS= read -r file; do
    count=0
    while IFS= read -r line; do
      count=$((count + 1))
      id="${prefix}-$(sed "s|^${folder}/||; s|\.jsonl$||; s|[^A-Za-z0-9]\{1,\}|-|g" <<< "$file")-${count}"
      place="runs/${MONTH}/${id}.json"
      is_kept "$place" && continue
      jq -R --arg id "$id" --arg time "$(date -u +%FT%TZ)" --arg run "${RECORD_URL:-}" "$CLEAN" <<< "$line" > "${work}/one.json" 2> /dev/null
      [[ -s "${work}/one.json" ]] || continue
      jq -c . "${work}/one.json" >> "${work}/new.jsonl"
      store "${work}/one.json" "$place"
    done < <(head -n "$LINES_LIMIT" "$file" | cut -c1-4000)
  done < <(find "$folder" -type f -name '*.jsonl' | sort)
}

add_totals() {
  local work="$1" place="totals/${MONTH}.json"
  git cat-file -p "${RECORDS_REF}:${place}" > "${work}/before.json" 2> /dev/null || echo '{"usd": 0, "runs": 0, "without_cost": 0}' > "${work}/before.json"
  jq -s --slurpfile before "${work}/before.json" '$before[0] as $b | {
    usd: ($b.usd + (map(.usd // 0) | add // 0)), runs: ($b.runs + length),
    without_cost: ($b.without_cost + (map(select(.usd == null)) | length))}' "${work}/new.jsonl" > "${work}/after.json"
  store "${work}/after.json" "$place"
}

commit_records() {
  local folder="$1" prefix="$2" work="$3" parent commit
  export GIT_INDEX_FILE="${work}/index"
  rm -f "$GIT_INDEX_FILE"
  fetch_records
  parent="$(git rev-parse --quiet --verify "$RECORDS_REF")"
  [[ -z "$parent" ]] || git read-tree "$parent"
  add_records "$folder" "$prefix" "$work"
  [[ -s "${work}/new.jsonl" ]] || return 0
  add_totals "$work"
  commit="$(git commit-tree "$(git write-tree)" ${parent:+-p "$parent"} -m "record $(wc -l < "${work}/new.jsonl" | tr -d ' ') agent runs")" || return 1
  git -c core.hooksPath=/dev/null push --quiet origin "${commit}:refs/heads/${RECORDS_BRANCH}"
}

keep_records() {
  local folder="${1%/}" prefix="$2" work attempt status=1
  [[ -n "$(find "$folder" -type f -name '*.jsonl' 2> /dev/null)" ]] || return 0
  work="$(mktemp -d)"
  for ((attempt = 1; attempt <= PUSH_ATTEMPTS; attempt++)); do
    (commit_records "$folder" "$prefix" "$work") && status=0 && break
    sleep "$((RANDOM % attempt + ${RECORD_PAUSE:-1}))"
  done
  rm -rf "$work"
  [[ "$status" -eq 0 ]] || echo "::warning::the records of the agent could not be kept" >&2
  return "$status"
}

runs_of_month() {
  git ls-tree --name-only "$RECORDS_REF" "runs/$1/" | sed "s|^|${RECORDS_REF}:|" | git cat-file --batch='' | jq -s .
}

SUMMARY='
  def padded($widths): [., $widths] | transpose | map(.[0] + " " * (.[1] - (.[0] | length))) | join("  ") | sub(" +$"; "");
  def money: if . == null then "?" else "$" + (. * 100 | round / 100 | tostring) end;
  def line: [.job, .tool, .model, (.runs | tostring), (.done | tostring), (.seconds | tostring), (.usd | money), (.unknown | tostring)];
  [["JOB", "TOOL", "MODEL", "RUNS", "DONE", "SECONDS EACH", "COST", "COST UNKNOWN"], (group_by([.job, .tool, .model])[] | {job: .[0].job, tool: .[0].tool, model: (.[0].model // "" | if . == "" then "its own default" else . end), runs: length,
    done: (map(select(.outcome == "done")) | length), seconds: (map(.seconds // 0) | add / length | round),
    usd: (map(.usd // empty) | add), unknown: (map(select(.usd == null)) | length)} | line)]
  | (transpose | map(map(length) | max)) as $widths | .[] | padded($widths)'

show_records() {
  local month="${1:-$MONTH}" runs
  if ! fetch_records; then
    echo "There are no records yet. CI writes them to the branch ${RECORDS_BRANCH} after the first run of an agent."
    return 0
  fi
  runs="$(runs_of_month "$month")"
  if [[ "$(jq length <<< "$runs")" -eq 0 ]]; then
    echo "No agent ran in ${month}."
    return 0
  fi
  jq -r "$SUMMARY" <<< "$runs"
  jq -r --arg limit "$(factory .agents.monthly_usd)" --arg month "$month" \
    '"\n\($month): \(length) runs, $\((map(.usd // 0) | add) * 100 | round / 100)" + (if $limit == "" then "" else " of $\($limit)" end)' <<< "$runs"
}

case "${1:-}" in
  keep) keep_records "${2:?folder required}" "${3:?prefix required}" ;;
  show) show_records "${2:-}" ;;
  *)
    echo "usage: records.sh keep <folder> <prefix> | show [<month>]" >&2
    exit 2 ;;
esac
