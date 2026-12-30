#!/usr/bin/env bash

set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"
. "${SCRIPT_DIR}/../host/host.sh"

SKIP_LABEL="$(factory .ci.labels.skip_tests)"
RISK_LABELS="$(factory '.ci.labels | .risk_high, .risk_low')"

mark_skipped() {
  if [[ "$1" == "true" ]]; then
    host label "$PR_NUMBER" "$SKIP_LABEL"
  else
    host unlabel "$PR_NUMBER" "$SKIP_LABEL"
  fi
}

mark_risk() {
  local label other
  label="$(bash "${SCRIPT_DIR}/risk-paths.sh" label < "$1")"
  while IFS= read -r other; do
    [[ "$other" == "$label" ]] || host unlabel "$PR_NUMBER" "$other"
  done <<< "$RISK_LABELS"
  host label "$PR_NUMBER" "$label"
  echo "### ${label}"
  bash "${SCRIPT_DIR}/risk-paths.sh" critical < "$1" | sed 's/^/- `/; s/$/`/'
}

describe_checks() {
  if [[ "$SKIP_TESTS" == "true" ]]; then
    echo "[skip-tests] on the head commit, nothing ran"
  elif [[ "$HAS_PROJECTS" == "false" ]]; then
    echo "No project changed"
  else
    echo "Project checks: ${CHECK_RESULT}, critical flows: ${FLOWS_RESULT}"
  fi
}

record_checks() {
  local folder="$1" state description context passed
  state="$(bash "${SCRIPT_DIR}/pr-verdict.sh" "$SKIP_TESTS" "$HAS_PROJECTS" "$CHECK_RESULT" "$FLOWS_NEEDED" "$FLOWS_RESULT")"
  description="$(describe_checks)"
  for context in tests-passed arch-check-passed; do
    host record "$HEAD_SHA" "$state" "$context" "$description"
  done
  echo "${state}: ${description}"
  [[ "$state" == "success" ]] || return 0
  passed="$({ find "$folder" -name suite.txt -exec cat {} + 2> /dev/null || true; } | bash "${SCRIPT_DIR}/tested-suites.sh" entries)"
  [[ -z "$passed" ]] || host record "$HEAD_SHA" success full-suites "$passed" \
    || echo "::warning::the passed suites were not recorded; the release runs them again"
}

case "${1:-}" in
  skipped) mark_skipped "${2:?true or false required}" ;;
  risk) mark_risk "${2:?file with the changed paths required}" ;;
  checks) record_checks "${2:?folder with the tested suites required}" ;;
  *)
    echo "usage: pr-results.sh skipped true|false | risk <changed-files> | checks <suites-folder>" >&2
    exit 2 ;;
esac
