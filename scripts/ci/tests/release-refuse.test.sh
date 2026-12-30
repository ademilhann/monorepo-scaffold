#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../release-refuse.sh"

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

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export CALLS="${work_dir}/calls" GITHUB_ENV="${work_dir}/env" GITHUB_REPOSITORY="o/r" PR_NUMBER=7
mkdir "${work_dir}/bin"
cat > "${work_dir}/bin/gh" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$CALLS"
if [[ "$*" == *"body=@"* ]]; then args="$*"; cat "${args##*body=@}" >> "$CALLS"; fi
STUB
chmod 755 "${work_dir}/bin/gh"
PATH="${work_dir}/bin:$PATH"

echo "refuse"
MODE=approve bash "$script_under_test" <<< "**The release stopped:** a reason"
assert_eq "a refusal stops the gate" "1" "$?"
assert_eq "the reason is written on the pull request" "1" "$(grep -c 'issues/7/comments' "$CALLS")"
assert_eq "with its text" "1" "$(grep -c 'a reason' "$CALLS")"
assert_eq "an open pull request gets no label" "0" "$(grep -c 'release:refused' "$CALLS")"
assert_eq "the generic message is not needed any more" "REFUSED=true" "$(cat "$GITHUB_ENV")"

: > "$CALLS"
MODE=merged bash "$script_under_test" <<< "a reason"
assert_eq "a merged pull request is marked, so no later release carries it along" "1" \
  "$(grep -c 'issues/7/labels.*release:refused' "$CALLS")"

echo
echo "${pass_count} passed, ${fail_count} failed"
[[ "$fail_count" -eq 0 ]]
