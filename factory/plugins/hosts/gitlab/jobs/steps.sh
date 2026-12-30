#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

STAGE="${1:?stage required}"
export STEP_FOLDER="${RUNNER_TEMP}/factory-steps"
export BASE_REF="$CI_MERGE_REQUEST_TARGET_BRANCH_NAME" BASE_SHA="$CI_MERGE_REQUEST_DIFF_BASE_SHA" BRANCH="$CI_MERGE_REQUEST_SOURCE_BRANCH_NAME"
export PR_NUMBER="$CI_MERGE_REQUEST_IID"
ANSWERS="${NOTES}/steps/${NAME:-all}"
[[ "$(factory '.ci.agent.records // false')" != "true" ]] || export AGENT_RECORDS="${NOTES}/agent-records/${NAME:-all}"

of_job() {
  factory --arg name "$1" ".agents.jobs[\$name] | $2"
}

prepare_agent() {
  local secret
  secret="$(of_job "$1" .secret.name)"
  if [[ -z "${!secret:-}" && "$(of_job "$1" .secret.optional)" != "true" ]]; then
    echo "The variable ${secret} is not set, so this step is left out."
    return 1
  fi
  export "$(of_job "$1" .secret.env)=${!secret:-}"
  eval "$(of_job "$1" '.install[]')"
}

home_of() {
  if [[ "$2" == "base" ]]; then
    base_rules "factory/plugins/steps/$1/run.sh"
  else
    echo "."
  fi
}

run_step() {
  local name="$1" rules="$2" agent="$3" home
  if [[ "$agent" == "true" ]]; then
    prepare_agent "$name" || return 0
  fi
  home="$(home_of "$name" "$rules")" || return 1
  env -u FACTORY_JSON -u FACTORY_ROOT bash "${home}/scripts/ci/step.sh" run "$name"
}

fetch_branches
mkdir -p "$STEP_FOLDER" "$ANSWERS"
printf '%s\n' "${CI_MERGE_REQUEST_DESCRIPTION:-}" > "${STEP_FOLDER}/description.md"
if [[ "${CI_MERGE_REQUEST_DESCRIPTION_IS_TRUNCATED:-false}" == "true" ]]; then
  echo "GitLab hands only the first 2700 characters of the description to a pipeline; the steps read those."
fi

status=0
while IFS=$'\t' read -r name title rules agent blocks; do
  [[ -n "$name" ]] || continue
  echo "== ${title}"
  run_step "$name" "$rules" "$agent" < /dev/null || [[ "$blocks" != "true" ]] || status=1
  [[ ! -f "${STEP_FOLDER}/${name}.json" ]] || cp "${STEP_FOLDER}/${name}.json" "$ANSWERS"
done < <(factory --arg stage "$STAGE" '.steps[] | select(.stage == $stage) | [.name, .title, .rules, (.needs | index("agent") != null), .blocks] | @tsv')
exit "$status"
