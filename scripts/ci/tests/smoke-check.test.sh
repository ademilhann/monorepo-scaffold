#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../smoke-check.sh"

SMOKE_CHECK_NO_MAIN=1 . "${script_under_test}"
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

calls_file="$(mktemp)"
trap 'rm -f "$calls_file"' EXIT

fake_responses=()

fake_fetch() {
  local n
  n="$(wc -l < "$calls_file" | tr -d ' ')"
  echo "$1" >> "$calls_file"
  local response="${fake_responses[$n]:-}"
  if [[ "$response" == "__fail__" || -z "$response" ]]; then
    return 22
  fi
  printf '%s' "$response"
}

run_smoke() {
  : > "$calls_file"
  SMOKE_FETCH=fake_fetch SMOKE_DELAY=0 smoke_check "$@" >/dev/null 2>&1
  echo "$?"
}

call_count() {
  wc -l < "$calls_file" | tr -d ' '
}

echo "smoke_check"

fake_responses=("OK")
assert_eq "a healthy endpoint passes on the first attempt" "0" "$(run_smoke https://api.ms.example/_monitoring/ready OK 5)"
assert_eq "a healthy endpoint is fetched once" "1" "$(call_count)"

fake_responses=("__fail__" "__fail__" "OK")
assert_eq "an endpoint that recovers within the attempts passes" "0" "$(run_smoke https://api.ms.example/_monitoring/ready OK 5)"
assert_eq "it stops fetching once the endpoint answers" "3" "$(call_count)"

fake_responses=("__fail__" "__fail__" "__fail__")
assert_eq "an endpoint that never answers fails" "1" "$(run_smoke https://api.ms.example/_monitoring/ready OK 3)"
assert_eq "it fetches exactly the number of attempts" "3" "$(call_count)"

fake_responses=('{"version":"2.4.0"}' '{"version":"2.4.0"}')
assert_eq "the old version still being served fails" "1" "$(run_smoke https://web.example.com/version.json '"version":"2.4.1"' 2)"

fake_responses=('{"version":"2.4.0"}' '{"version":"2.4.1"}')
assert_eq "the new version appearing within the attempts passes" "0" "$(run_smoke https://web.example.com/version.json '"version":"2.4.1"' 5)"

fake_responses=("anything")
assert_eq "an empty expectation accepts any successful response" "0" "$(run_smoke https://web.example.com/ '' 1)"

assert_eq "a missing url is a usage error" "2" "$(run_smoke '' OK 1)"
assert_eq "a non-numeric attempt count is a usage error" "2" "$(run_smoke https://web.example.com/ OK many)"

echo
echo "passed: ${pass_count}  failed: ${fail_count}"
[ "$fail_count" -eq 0 ]
