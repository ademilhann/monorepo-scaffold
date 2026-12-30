#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

STAGES_DIR="${NOTES}/stages"

value() {
  sed -n "s/^$1=//p" "$2" 2> /dev/null
}

stage_of() {
  local folder="${STAGES_DIR}/$1"
  if [[ -f "${folder}/live" ]]; then
    echo "live"
  elif [[ -f "${folder}/deploying" ]]; then
    echo "deploy"
  elif [[ -f "${folder}/release.env" && "$(unit "$1" '.served | tostring')" == "false" ]]; then
    echo "released"
  elif [[ -f "${folder}/release.env" ]]; then
    echo "before-deploy"
  elif [[ -f "${folder}/started" ]]; then
    echo "not-released"
  else
    echo "waiting"
  fi
}

collect() {
  local name
  mkdir -p "${NOTES}/collected"
  for name in $UNITS; do
    jq -n --arg unit "$name" --arg stage "$(stage_of "$name")" --arg version "$(value VERSION "${STAGES_DIR}/${name}/release.env")" \
      '{unit: $unit, stage: $stage, version: $version}' > "${NOTES}/collected/${name}.json"
  done
  STAGES="$(bash "${CI_SCRIPTS}/release-stages.sh" collect "${NOTES}/collected" "$UNITS")"
  FAILED="$(bash "${CI_SCRIPTS}/release-stages.sh" units "$STAGES" deploy)"
  LIVE="$(bash "${CI_SCRIPTS}/release-stages.sh" units "$STAGES" live)"
  export STAGES
}

watch() {
  export WATCH="skipped" BROKEN=""
  [[ -f "${NOTES}/before-done" && -z "$FAILED" && -n "$LIVE" ]] || return 0
  if BROKEN="$(bash "${CI_SCRIPTS}/release-watch.sh" watch "${NOTES}/baseline.txt")"; then
    WATCH="success"
  else
    WATCH="failure"
  fi
}

take_part() {
  local file="${NOTES}/$1.env"
  FACTORY_OUTPUT="$file" bash "${CI_SCRIPTS}/after-rollback.sh" "$1"
}

secure_main() {
  export REASON="$1" SUMMARY="$ROLLED_BACK" LOCK LOCK_URL RESULT="" PR_URL=""
  push_with_token
  fetch_branches
  git checkout --quiet --detach "origin/${MAIN_BRANCH}"
  take_part lock
  LOCK="$(value number "${NOTES}/lock.env")"
  LOCK_URL="$(value url "${NOTES}/lock.env")"
  take_part revert
  RESULT="$(value result "${NOTES}/revert.env")"
  if [[ "$RESULT" == "pushed" ]]; then
    take_part open
    PR_URL="$(value url "${NOTES}/open.env")"
  fi
  take_part outcome
  MAIN_SUMMARY="$(sed -e '/^summary<</d' -e '/^END_OF_VALUE$/d' "${NOTES}/outcome.env")"
}

roll_back() {
  export ROLLBACK="skipped" ROLLED_BACK="" MAIN_SUMMARY=""
  local reason="${BROKEN:-${FAILED:+the deploy of ${FAILED}}}"
  [[ -f "${NOTES}/before-done" && -n "$reason" ]] || return 0
  bash "${JOBS_DIR}/deploy-tools.sh"
  if ROLLED_BACK="$(bash "${CI_SCRIPTS}/roll-back-units.sh" "${NOTES}/versions.txt")"; then
    ROLLBACK="success"
  else
    ROLLBACK="failure"
  fi
  echo "$ROLLED_BACK"
  secure_main "$reason"
}

report() {
  export RUN_URL="$CI_PIPELINE_URL" BEFORE="success"
  export DEPLOY_AGAIN="run a new pipeline of \`${MAIN_BRANCH}\` on the [Pipelines](${CI_PROJECT_URL}/-/pipelines/new) page with the unit and the operation \`deploy\`"
  [[ "${WATCHED:-}" != "true" || -f "${NOTES}/before-done" ]] || BEFORE="failure"
  {
    echo "<!-- release-on-approval -->"
    bash "${CI_SCRIPTS}/release-report.sh"
  } > report.md
  cat report.md
  [[ -z "${PR_NUMBER:-}" ]] || host comment "$PR_NUMBER" report.md
}

main() {
  collect
  watch
  roll_back
  report
  if grep -qE '\*\*(The release is not complete|The release was taken back|The release is broken)' report.md; then
    exit 1
  fi
  exit 0
}

main
