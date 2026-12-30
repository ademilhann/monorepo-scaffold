#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

STAGES="${STAGES:-[]}"
ROLLOUT_PERCENT="$(factory .ci.mobile.rollout_percent)"
RELEASE_PREFIX="$(factory .ci.branches.release_prefix)"

stage_field() {
  jq -r --arg name "$1" --arg field "$2" '[.[] | select(.unit == $name) | .[$field] // ""][0] // ""' <<< "$STAGES"
}

join_names() {
  paste -sd '|' - | sed 's/|/, /g'
}

what_broke() {
  {
    tr ' ' '\n' <<< "${BROKEN:-}" | sed '/^$/d'
    jq -r '.[] | select(.stage == "deploy") | "the deploy of \(.unit)"' <<< "$STAGES"
  } | join_names
}

title_of() {
  local version
  version="$(stage_field "$1" version)"
  echo "${1}${version:+ ${version}}"
}

mobile_line() {
  local title="$1"
  if [[ "${PROMOTE_MOBILE:-}" == "success" ]]; then
    echo "- ✅ ${title}: the update is open to everyone (100%)"
  else
    echo "- ⚠️ ${title}: the update stays at ${ROLLOUT_PERCENT}% of the users"
  fi
}

released_line() {
  local title="$1"
  if [[ "$2" != "store" ]]; then
    echo "- ✅ ${title}: released, nothing to deploy"
  elif [[ "${PUBLISH_STORE:-}" == "success" ]]; then
    echo "- ✅ ${title}: the store build is on its way. Submit it for review in App Store Connect and in the Play Console"
  else
    echo "- ❌ ${title}: the store build did not start"
  fi
}

unit_line() {
  local name="$1" title operation
  title="$(title_of "$name")"
  operation="$(stage_field "$name" operation)"
  case "$(stage_field "$name" stage)" in
    live)
      if [[ -n "$operation" ]]; then
        mobile_line "$title"
      else
        echo "- ✅ ${title}: live"
      fi ;;
    deploy) echo "- ❌ ${title}: the deploy failed" ;;
    before-deploy) echo "- ❌ ${title}: stopped in the tests or the build, production is unchanged" ;;
    not-released) echo "- ❌ ${title}: never reached its release branch, production is unchanged" ;;
    unknown) echo "- ⚠️ ${title}: the result of the deploy could not be read, look at production" ;;
    released) released_line "$title" "$operation" ;;
    *) echo "- ⏭️ ${title}: not released" ;;
  esac
}

watch_line() {
  case "${WATCH:-}" in
    success) echo "- ✅ Production check: every app answers" ;;
    failure | cancelled) echo "- ⚠️ The production check could not run, look at production once yourself" ;;
  esac
}

release_lines() {
  local name
  for name in ${UNITS:-}; do
    unit_line "$name"
  done
  watch_line
}

print_footer() {
  echo
  echo "Version bump: \`${BUMP:-}\` · [workflow run](${RUN_URL:-})"
}

print_rollback() {
  if [[ "$ROLLBACK" == "success" ]]; then
    echo "❌ **The release was taken back.** Broken: $(what_broke)"
  else
    echo "🚨 **The release is broken and could not be taken back completely. Someone has to act.** Broken: $(what_broke)"
  fi
  echo
  printf '%s\n' "${ROLLED_BACK:-The workflow run has the details.}"
  echo
  printf '%s\n' "${MAIN_SUMMARY:-}"
}

print_release() {
  local lines
  lines="$(release_lines)"
  if grep -qE '^- (❌|⚠️|⏭️)' <<< "$lines"; then
    echo "⚠️ **The release is not complete.**"
  else
    echo "✅ **Released.**"
  fi
  echo
  echo "$lines"
  if grep -q 'tests or the build' <<< "$lines"; then
    echo
    echo "If the failure was temporary, ${DEPLOY_AGAIN:-run the Deploy workflow from \`${RELEASE_PREFIX}<unit>\` on the [Actions](${ACTIONS_URL:-}) page with the operation \`deploy\`}. If the code is wrong, the pull request that fixes it releases again."
  fi
}

is_partial_rerun() {
  [[ -n "${ATTEMPT:-}" && "$ATTEMPT" != "${RUN_ATTEMPT:-$ATTEMPT}" ]]
}

print_report() {
  if [[ -z "${UNITS:-}" ]]; then
    echo "✅ **Merged.** There is nothing to release."
  elif is_partial_rerun; then
    echo "⚠️ **Nothing new was released.** Only a part of this run was started again, so the noted versions may be old. Edit the pull request description to go on with the release."
  elif [[ "${BEFORE:-}" == "failure" || "${BEFORE:-}" == "cancelled" ]]; then
    echo "⚠️ **The release is not complete.** The pull request was merged, but preparing the release failed. Production is unchanged."
  elif [[ "${ROLLBACK:-skipped}" != "skipped" ]]; then
    print_rollback
  else
    print_release
  fi
  print_footer
}

print_report
