#!/usr/bin/env bash

set -eo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

BASE="origin/${CI_MERGE_REQUEST_TARGET_BRANCH_NAME}"
CHANGED="${NOTES}/changed-files.txt"
fetch_branches
git diff --name-only --no-renames "${BASE}...HEAD" > "$CHANGED"
COMMIT_MSG="$(git log -1 --format=%B "$HEAD_SHA")" bash "${CI_SCRIPTS}/detect-skip-flags.sh" > "${NOTES}/flags.env"
skip_tests=false skip_journey=false skip_e2e=false
. "${NOTES}/flags.env"
rules="$(base_rules scripts/ci/risk-paths.sh)"
risk="$(env -u FACTORY_JSON -u FACTORY_ROOT bash "${rules}/scripts/ci/risk-paths.sh" level < "$CHANGED")"
flows=false
[[ -z "$(factory '.ci.flows.project // ""')" ]] || flows="$(bash "${CI_SCRIPTS}/flow-paths.sh" needed "$risk" "$skip_tests" "$skip_e2e" < "$CHANGED")"
projects="$(bash "${CI_SCRIPTS}/changed-projects.sh" < "$CHANGED" | sed -n 's/^projects=//p' | jq -r 'map(.name) | join(" ")')"
{
  echo "SKIP_TESTS=${skip_tests}"
  echo "SKIP_JOURNEY=${skip_journey}"
  echo "RISK=${risk}"
  echo "FLOWS=${flows}"
  echo "CHANGED_PROJECTS=${projects}"
} | tee "${NOTES}/prepare.env"
