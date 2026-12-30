#!/usr/bin/env bash

set -eo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

ANSWER_LIMIT=1000000
export STEP_FOLDER="${RUNNER_TEMP}/factory-steps"

answer_of() {
  local job="$1" file="$2"
  gitlab_get "/jobs/${job}/artifacts/.factory/steps/${file}" 2> /dev/null | head -c "$ANSWER_LIMIT"
}

publish_answer() {
  local job="$1" group="$2" name="$3" output="${STEP_FOLDER}/$3.json"
  answer_of "$job" "${group}/${name}.json" > "$output" || { rm -f "$output"; return 0; }
  if [[ "$(factory --arg name "$name" '.steps[] | select(.name == $name) | .once')" == "true" ]] \
    && bash "${CI_SCRIPTS}/step.sh" is-done "$name"; then
    return 0
  fi
  echo "== ${name} of ${group}"
  bash "${CI_SCRIPTS}/step.sh" publish "$name" || echo "${name} could not be published" >&2
}

publish_records() {
  local job="$1" group="$2" name="$3" folder="${RUNNER_TEMP}/records/$1"
  mkdir -p "$folder"
  gitlab_get "/jobs/${job}/artifacts/.factory/agent-records/${group}/${name}.jsonl" 2> /dev/null | head -c "$ANSWER_LIMIT" > "${folder}/${name}.jsonl"
  [[ -s "${folder}/${name}.jsonl" ]] || rm -f "${folder}/${name}.jsonl"
}

publish_answers() {
  local job group stage name
  while IFS=$'\t' read -r job group stage; do
    while IFS= read -r name; do
      [[ -z "$name" ]] || publish_answer "$job" "$group" "$name" < /dev/null
      [[ -z "$name" ]] || publish_records "$job" "$group" "$name" < /dev/null
    done < <(factory --arg stage "$stage" '.steps[] | select(.stage == $stage and (.writes | length > 0)) | .name')
  done < <(jq -r '.[] | select(.artifacts_file != null)
    | [.id] + (if .name == "rules" then ["all", "pull_request"] elif .name == "results" then ["all", "summary"]
        elif .name | startswith("check:") then [.name[6:], "project"] else empty end) | @tsv' jobs.json)
}

PR_NUMBER="$(merge_request_number)"
export PR_NUMBER
host pull "$PR_NUMBER" > pull.json
HEAD_SHA="$(jq -r .head.sha pull.json)"
host files "$PR_NUMBER" | jq -r '.[].filename' > files.txt
COMMIT_MSG="$(host message_of "$HEAD_SHA")" bash "${CI_SCRIPTS}/detect-skip-flags.sh" > flags.env
skip_tests=false
. ./flags.env
bash "${CI_SCRIPTS}/pr-results.sh" skipped "$skip_tests"
bash "${CI_SCRIPTS}/pr-results.sh" risk files.txt
gitlab_head_jobs "$PR_NUMBER" > jobs.json
bash "${CI_SCRIPTS}/step.sh" read
publish_answers
push_with_token
RECORD_URL="$(jq -r .web_url pull.json)" bash "${JOBS_DIR}/../../../../../scripts/agent/records.sh" keep "${RUNNER_TEMP}/records" "job" || true
