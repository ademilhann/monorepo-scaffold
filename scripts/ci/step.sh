#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"
. "${SCRIPT_DIR}/../host/host.sh"

STEP_FOLDER="${STEP_FOLDER:-${RUNNER_TEMP:-/tmp}/factory-steps}"
DESCRIPTION="${STEP_FOLDER}/description.md"
COMMENTS="${STEP_FOLDER}/comments.txt"
WRITE_ATTEMPTS=3
VERDICTS="pass warn fail"

manifest() {
  factory --arg name "$1" ".steps[] | select(.name == \$name) | $2"
}

output_of() {
  echo "${STEP_FOLDER}/$1.json"
}

read_description() {
  host pull "$PR_NUMBER" | jq -r '.body // ""'
}

read_pull_request() {
  mkdir -p "$STEP_FOLDER"
  read_description > "$DESCRIPTION" && host comments "$PR_NUMBER" > "$COMMENTS"
}

write_input() {
  jq -n --arg stage "$1" --arg base "${BASE_SHA:-}" --arg base_ref "origin/${BASE_REF:-}" --arg head "${HEAD_SHA:-}" \
    --arg branch "${BRANCH:-}" --arg number "${PR_NUMBER:-}" --arg name "${NAME:-}" --arg path "${PROJECT:-}" \
    --arg risk "${RISK:-}" --arg description "$DESCRIPTION" --arg comments "$COMMENTS" \
    '{contract: 1, stage: $stage, base: $base, base_ref: $base_ref, head: $head, branch: $branch, number: $number, risk: $risk,
      description: $description, comments: $comments}
      + (if $name == "" then {} else {project: {name: $name, path: $path}} end)'
}

undeclared_writes() {
  jq -r --argjson allowed "$(manifest "$1" '.writes | tojson')" \
    '[keys[] | select(. != "verdict" and . != "message")] - $allowed | join(", ")' "$(output_of "$1")"
}

marker_of() {
  echo "<!-- pr-${1//_/-} -->"
}

is_done() {
  grep -qF "$(marker_of "$1")" "$COMMENTS" 2> /dev/null
}

broken_output() {
  local name="$1" verdict extra
  verdict="$(jq -r '.verdict // ""' "$(output_of "$name")" 2> /dev/null)"
  if [[ -z "$verdict" || " $VERDICTS " != *" $verdict "* ]]; then
    echo "it gave no verdict"
    return
  fi
  extra="$(undeclared_writes "$name")"
  [[ -z "$extra" ]] || echo "it wants to write ${extra}, which its plugin.yml does not declare"
}

give_verdict() {
  local name="$1" problem="$2" verdict message
  if [[ -n "$problem" ]]; then
    verdict="fail"
    message="the step ${name} broke its contract: ${problem}"
    rm -f "$(output_of "$name")"
  else
    verdict="$(jq -r .verdict "$(output_of "$name")")"
    message="$(jq -r '.message // ""' "$(output_of "$name")")"
  fi
  if [[ "$verdict" == "fail" && "$(manifest "$name" .blocks)" == "true" ]]; then
    echo "::error::${message:-$name failed}"
    return 1
  fi
  case "$verdict" in
    pass) echo "${message:-passed}" ;;
    *) echo "::warning::${message:-$name}" ;;
  esac
}

run_step() {
  local name="$1" folder
  folder="$(manifest "$name" .folder)"
  if [[ -z "$folder" ]]; then
    echo "::error::there is no step ${name}" >&2
    return 2
  fi
  mkdir -p "$STEP_FOLDER"
  touch "$DESCRIPTION" "$COMMENTS"
  rm -f "$(output_of "$name")"
  write_input "$(manifest "$name" .stage)" > "${STEP_FOLDER}/${name}.input.json"
  env -u GH_TOKEN -u GITHUB_TOKEN AGENT_JOB="$name" FACTORY_ROOT="$FACTORY_ROOT" STEP_INPUT="${STEP_FOLDER}/${name}.input.json" \
    STEP_OUTPUT="$(output_of "$name")" bash "${FACTORY_ROOT}/${folder}/run.sh"
  give_verdict "$name" "$(broken_output "$name")"
}

place_in_description() {
  local name="$1" attempt before="${STEP_FOLDER}/before.md" after="${STEP_FOLDER}/after.md" now="${STEP_FOLDER}/now.md"
  jq -r '.description' "$(output_of "$name")" | sed '/./,$!d' > "${STEP_FOLDER}/block.md"
  [[ -n "$(tr -d '[:space:]' < "${STEP_FOLDER}/block.md")" ]] || : > "${STEP_FOLDER}/block.md"
  for ((attempt = 0; attempt < WRITE_ATTEMPTS; attempt++)); do
    read_description > "$before" || return 1
    BLOCK_NAME="${name//_/-}" bash "${SCRIPT_DIR}/test-guard.sh" place "${STEP_FOLDER}/block.md" < "$before" > "$after" || return 1
    cmp -s "$before" "$after" && return 0
    read_description > "$now" || return 1
    if cmp -s "$before" "$now"; then
      host describe "$PR_NUMBER" "$after"
      return
    fi
  done
  echo "::warning::the description kept changing, so ${name} was not written into it"
}

publish_step() {
  local name="$1" output status=0
  output="$(output_of "$name")"
  [[ -f "$output" ]] || return 0
  if [[ "$(jq 'has("description")' "$output")" == "true" ]]; then
    place_in_description "$name" || status=1
  fi
  if [[ -n "$(jq -r '.comment // ""' "$output")" ]]; then
    jq -r --arg marker "$(marker_of "$name")" \
      'if .comment | startswith($marker) then .comment else "\($marker)\n\n\(.comment)" end' "$output" > "${STEP_FOLDER}/comment.md"
    host comment "$PR_NUMBER" "${STEP_FOLDER}/comment.md" || status=1
  fi
  return "$status"
}

case "${1:-}" in
  is-done) is_done "${2:?step required}" ;;
  read) read_pull_request ;;
  run) run_step "${2:?step required}" ;;
  publish) publish_step "${2:?step required}" ;;
  *)
    echo "usage: step.sh read | is-done <step> | run <step> | publish <step>" >&2
    exit 2 ;;
esac
