#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../detect-skip-flags.sh"

SKIP_FLAGS_NO_MAIN=1 . "${script_under_test}"
set +e

pass_count=0
fail_count=0

assert_eq() {
  local desc="$1" expected="$2" actual="$3"
  if [[ "$expected" == "$actual" ]]; then
    pass_count=$((pass_count + 1))
    echo "  ok   $desc"
  else
    fail_count=$((fail_count + 1))
    echo "  FAIL $desc"
    echo "         expected: [$expected]"
    echo "         actual:   [$actual]"
  fi
}

assert_status() {
  local desc="$1" expected="$2" actual="$3"
  assert_eq "$desc" "$expected" "$actual"
}

flags_of() {
  compute_flags "$1" | tr '\n' ' ' | sed -e 's/ $//'
}

echo "compute_flags"

assert_eq "a plain message skips nothing" \
  "skip_tests=false skip_e2e=false skip_journey=false" \
  "$(flags_of 'feat(ms-api): add product search endpoint')"

assert_eq "[skip-tests] skips every suite" \
  "skip_tests=true skip_e2e=true skip_journey=true" \
  "$(flags_of 'chore(root): tweak ci

[skip-tests]')"

assert_eq "the singular [skip-test] is accepted too" \
  "skip_tests=true skip_e2e=true skip_journey=true" \
  "$(flags_of 'chore(root): tweak ci [skip-test]')"

assert_eq "[skip-e2e] leaves unit and journey alone" \
  "skip_tests=false skip_e2e=true skip_journey=false" \
  "$(flags_of 'fix(ms-ui-web): header spacing

[skip-e2e]')"

assert_eq "[skip-journey] leaves unit and e2e alone" \
  "skip_tests=false skip_e2e=false skip_journey=true" \
  "$(flags_of 'fix(ms-api): null guard

[skip-journey]')"

assert_eq "the narrow flags combine" \
  "skip_tests=false skip_e2e=true skip_journey=true" \
  "$(flags_of 'chore(all): docs

[skip-e2e] [skip-journey]')"

assert_eq "a flag in the footer is found" \
  "skip_tests=true skip_e2e=true skip_journey=true" \
  "$(flags_of 'refactor(all): rename

body line one
body line two

[skip-tests]
Co-Authored-By: Someone <a@b.c>')"

assert_eq "a look-alike token does not trigger a skip" \
  "skip_tests=false skip_e2e=false skip_journey=false" \
  "$(flags_of 'docs(root): explain [skip-tests-later] and skip-tests')"

assert_eq "an empty message skips nothing" \
  "skip_tests=false skip_e2e=false skip_journey=false" \
  "$(flags_of '')"

echo "skip_label_action"

assert_eq "a skipped head commit adds the skip-tests label" \
  "add" "$(skip_label_action true)"

assert_eq "a tested head commit removes the skip-tests label" \
  "remove" "$(skip_label_action false)"

assert_eq "an unknown value removes the label instead of marking the PR" \
  "remove" "$(skip_label_action '')"

assert_eq "the label is named after the flag" \
  "skip-tests" "$SKIP_TESTS_LABEL"

echo "resolve_commit_msg"

assert_eq "COMMIT_MSG wins over git" \
  "seeded message [skip-tests]" \
  "$(COMMIT_MSG='seeded message [skip-tests]' GITHUB_EVENT_NAME=push resolve_commit_msg)"

head_sha="$(git rev-parse HEAD)"
head_msg="$(git log -1 --format=%B HEAD)"

assert_eq "a pull_request reads the PR head commit, not the merge commit" \
  "$(printf '%s' "$head_msg")" \
  "$(env -u COMMIT_MSG GITHUB_EVENT_NAME=pull_request PR_HEAD_SHA="$head_sha" bash -c "SKIP_FLAGS_NO_MAIN=1 . '${script_under_test}'; resolve_commit_msg" 2>/dev/null)"

(env -u COMMIT_MSG GITHUB_EVENT_NAME=pull_request bash -c "SKIP_FLAGS_NO_MAIN=1 . '${script_under_test}'; resolve_commit_msg" >/dev/null 2>&1)
assert_status "a pull_request without PR_HEAD_SHA fails instead of guessing" "1" "$?"

assert_eq "any other event reads HEAD" \
  "$(printf '%s' "$head_msg")" \
  "$(env -u COMMIT_MSG GITHUB_EVENT_NAME=workflow_dispatch bash -c "SKIP_FLAGS_NO_MAIN=1 . '${script_under_test}'; resolve_commit_msg" 2>/dev/null)"

echo "main"

out_file="$(mktemp)"
COMMIT_MSG='chore(root): ci [skip-tests]' GITHUB_OUTPUT="$out_file" \
  bash "${script_under_test}" >/dev/null 2>&1
assert_eq "main appends key=value lines to GITHUB_OUTPUT" \
  "skip_tests=true skip_e2e=true skip_journey=true" \
  "$(tr '\n' ' ' < "$out_file" | sed -e 's/ $//')"
rm -f "$out_file"

out_file="$(mktemp)"
COMMIT_MSG='feat(ms-api): add endpoint' GITHUB_OUTPUT="$out_file" \
  bash "${script_under_test}" >/dev/null 2>&1
assert_eq "main writes explicit false values, never an empty output" \
  "skip_tests=false skip_e2e=false skip_journey=false" \
  "$(tr '\n' ' ' < "$out_file" | sed -e 's/ $//')"
rm -f "$out_file"

unresolvable="$(env -u COMMIT_MSG GITHUB_EVENT_NAME=pull_request bash "${script_under_test}" 2>/dev/null | tr '\n' ' ' | sed -e 's/ $//')"
assert_eq "an unresolvable message runs every suite" \
  "skip_tests=false skip_e2e=false skip_journey=false" \
  "$unresolvable"

env -u COMMIT_MSG GITHUB_EVENT_NAME=pull_request bash "${script_under_test}" >/dev/null 2>&1
assert_status "an unresolvable message still exits 0" "0" "$?"

assert_eq "main prints the flags when GITHUB_OUTPUT is unset" \
  "skip_tests=true skip_e2e=true skip_journey=true" \
  "$(env -u GITHUB_OUTPUT COMMIT_MSG='chore(root): ci [skip-tests]' bash "${script_under_test}" | tr '\n' ' ' | sed -e 's/ $//')"

echo
echo "passed: ${pass_count}  failed: ${fail_count}"
[[ "$fail_count" -eq 0 ]]
