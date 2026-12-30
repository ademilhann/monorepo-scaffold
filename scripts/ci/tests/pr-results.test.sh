#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source_dir="$(cd "${tests_dir}/../../.." && pwd)"
. "${tests_dir}/assert.sh"
. "${tests_dir}/paper-host.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
shop="${work_dir}/shop"
export PAPER="${work_dir}/paper"
mkdir -p "$shop" "$PAPER" "${work_dir}/suites/api"
cp -R "${source_dir}/factory" "${source_dir}/scripts" "$shop"
cp "${source_dir}/factory/tests/fixture.yml" "${shop}/factory.yml"
install_paper_host "$shop"
export PR_NUMBER=7 HEAD_SHA=abc SKIP_TESTS=false HAS_PROJECTS=true CHECK_RESULT=success FLOWS_NEEDED=false FLOWS_RESULT=skipped

results() {
  : > "${PAPER}/calls"
  bash "${shop}/scripts/ci/pr-results.sh" "$@" > "${work_dir}/said" 2>&1
}

calls() {
  grep -c -- "$1" "${PAPER}/calls"
}

results skipped true
assert_eq "a skipped head commit is marked" "1" "$(calls '^label 7 skip-tests')"
results skipped false
assert_eq "and the mark goes with the next one" "1" "$(calls '^unlabel 7 skip-tests')"

echo "factory.yml" > "${work_dir}/changed"
results risk "${work_dir}/changed"
assert_eq "a critical path is a high risk" "1 1" "$(calls '^label 7 risk:high') $(calls '^unlabel 7 risk:low')"
assert_eq "and is named" "1" "$(grep -c 'factory.yml' "${work_dir}/said")"

echo "sf-api=0000000000000000" > "${work_dir}/suites/api/suite.txt"
results checks "${work_dir}/suites"
assert_eq "green checks are recorded under both names" "2" "$(calls '^record success .*-passed Project checks: success')"
assert_eq "with the suites that ran" "1" "$(calls '^record success full-suites sf-api=0000000000000000')"
CHECK_RESULT=failure results checks "${work_dir}/suites"
assert_eq "red ones too" "2" "$(calls '^record failure')"
assert_eq "without suites" "0" "$(calls 'full-suites')"
results checks "${work_dir}/nowhere"
assert_eq "no suite is no error" "2" "$(calls '^record')"

finish
