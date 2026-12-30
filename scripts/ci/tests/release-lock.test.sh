#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../release-lock.sh"

RELEASE_LOCK_NO_MAIN=1 . "${script_under_test}"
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

body_file="$(mktemp)"
trap 'rm -f "$body_file"' EXIT

locks="$(jq -cn --arg api "PR #5 broke
$(marker sf-api)" --arg ui "$(marker "sf-ui-admin sf-mobile")" \
  '[{number: 12, body: $api}, {number: 13, body: $ui}, {number: 14, body: null}]')"

blocking_for() {
  printf '%s\n' "$1" > "$body_file"
  blocking_locks "$body_file" "$2" <<< "$locks" | tr '\n' ' ' | sed 's/ $//'
}

echo "blocking_locks"
assert_eq "a lock on the same app blocks" "12" "$(blocking_for "adds a page" "sf-api")"
assert_eq "locks on other apps do not" "" "$(blocking_for "adds a page" "sf-ui-web")"
assert_eq "one shared app is enough" "12 13" "$(blocking_for "adds a page" "sf-api sf-mobile")"
assert_eq "a similar app name is another app" "" "$(blocking_for "adds a page" "sf-ui")"
assert_eq "a PR that releases nothing is never blocked" "" "$(blocking_for "docs" "")"
assert_eq "the PR that closes a lock passes it" "13" "$(blocking_for "Closes #12" "sf-api sf-mobile")"
assert_eq "every GitHub keyword counts" "" "$(blocking_for "this fixes: #12 and Resolved #13" "sf-api sf-mobile")"
assert_eq "a longer number is another issue" "12" "$(blocking_for "Closes #123" "sf-api")"
assert_eq "a shorter number is another issue" "12" "$(blocking_for "Closes #1" "sf-api")"
assert_eq "a mention does not close" "12" "$(blocking_for "see #12" "sf-api")"
assert_eq "no open lock blocks nothing" "" "$(printf 'x' > "$body_file"; blocking_locks "$body_file" sf-api <<< '[]')"

echo
echo "${pass_count} passed, ${fail_count} failed"
[[ "$fail_count" -eq 0 ]]
