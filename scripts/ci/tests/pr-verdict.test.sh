#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "$0")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../pr-verdict.sh"
passed=0
failed=0

assert_verdict() {
  local name="$1" expected="$2" actual
  shift 2
  actual="$(bash "$script_under_test" "$@" 2> /dev/null)"
  if [[ "$expected" == "$actual" ]]; then
    passed=$((passed + 1))
    echo "  ok   ${name}"
  else
    failed=$((failed + 1))
    echo "  FAIL ${name}"
    echo "         expected: [${expected}]"
    echo "         actual:   [${actual}]"
  fi
}

assert_verdict "green project checks pass" "success" false true success false skipped
assert_verdict "a failed project check fails" "failure" false true failure false skipped
assert_verdict "a cancelled project check fails" "failure" false true cancelled false skipped
assert_verdict "changed projects whose check never ran fail" "failure" false true skipped false skipped
assert_verdict "a PR without a changed project passes" "success" false false skipped false skipped
assert_verdict "a head commit that skips its tests passes" "success" true true skipped false skipped
assert_verdict "a discovery that crashed before its outputs fails" "failure" "" "" skipped "" skipped
assert_verdict "a discovery that crashed after the skip flag fails" "failure" false "" skipped false skipped
assert_verdict "a check that failed is never excused by the other outputs" "failure" true false failure false skipped
assert_verdict "green flows pass" "success" false true success true success
assert_verdict "a broken flow fails" "failure" false true success true failure
assert_verdict "a cancelled flow run fails" "failure" false true success true cancelled
assert_verdict "needed flows that never ran fail" "failure" false true success true skipped
assert_verdict "an unknown need for flows fails" "failure" false true success "" skipped
assert_verdict "green flows never excuse a failed project check" "failure" false true failure true success

echo
echo "passed: ${passed}  failed: ${failed}"
[[ "$failed" -eq 0 ]]
