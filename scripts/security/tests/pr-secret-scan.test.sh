#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script_under_test="${tests_dir}/../pr-secret-scan.sh"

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

if ! command -v "${GITLEAKS_BIN:-gitleaks}" >/dev/null 2>&1; then
  echo "gitleaks is not installed: brew install gitleaks, or set GITLEAKS_BIN" >&2
  exit 2
fi

fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT

random_chars() {
  local alphabet="$1" length="$2"
  LC_ALL=C tr -dc "$alphabet" </dev/urandom | head -c "$length"
}

commit_file() {
  local path="$1" content="$2"
  mkdir -p "$(dirname "$path")"
  printf '%s\n' "$content" > "$path"
  git add "$path"
  git -c user.name=test -c user.email=test@example.com commit -q -m "add $path"
  git rev-parse HEAD
}

scan_exit() {
  bash "$script_under_test" scan "$1" "$2" >/dev/null 2>&1
  echo $?
}

cd "$fixture" || exit 1
git init -q
base="$(commit_file README.md "fixture")"

fake_key="DO$(random_chars 'A-Z0-9' 18)"
fake_secret="$(random_chars 'A-Za-z0-9+/' 43)"

clean="$(commit_file src/app.ts 'export const greeting = "hello"')"
assert_eq "a clean range passes" "0" "$(scan_exit "$base" "$clean")"

leak="$(commit_file tools/export.sh "SPACES_KEY=${fake_key}
SPACES_SECRET=${fake_secret}")"
assert_eq "a range with a seeded secret fails" "1" "$(scan_exit "$base" "$leak")"

removed="$(git rm -q tools/export.sh && git -c user.name=test -c user.email=test@example.com commit -q -m "remove" && git rev-parse HEAD)"
assert_eq "a secret deleted by a later commit still fails" "1" "$(scan_exit "$base" "$removed")"
assert_eq "commits before the base are not scanned" "0" "$(scan_exit "$leak" "$removed")"

assert_eq "an unknown command exits with usage" "2" \
  "$(bash "$script_under_test" nope >/dev/null 2>&1; echo $?)"

echo
echo "${pass_count} passed, ${fail_count} failed"
[ "$fail_count" -eq 0 ]
