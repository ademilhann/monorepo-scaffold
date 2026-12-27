#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../repair-guard.sh"

REPAIR_GUARD_NO_MAIN=1 . "${script_under_test}"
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

fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT
cd "$fixture" || exit 1
git init -q -b main .

commit_as() {
  local email="$1" file="$2"
  echo "$RANDOM" >> "$file"
  git add "$file"
  git -c user.name=someone -c user.email="$email" commit -q -m "change $file"
  git rev-parse HEAD
}

human="human@example.com"

base_sha="$(commit_as "$human" README.md)"
git checkout -q -b claude/fix
failed_sha="$(commit_as "$human" app.kt)"

echo "repair_attempts"

assert_eq "a branch with only human commits has used no attempts" \
  "0" "$(repair_attempts main "$failed_sha")"

first_repair="$(commit_as "$REPAIR_AUTHOR_EMAIL" app.kt)"
assert_eq "one repair commit counts as one attempt" \
  "1" "$(repair_attempts main "$first_repair")"

git checkout -q main
commit_as "$REPAIR_AUTHOR_EMAIL" README.md >/dev/null
git checkout -q claude/fix
assert_eq "a repair commit already on the base branch is not counted" \
  "1" "$(repair_attempts main "$first_repair")"

echo "repair_mode"

assert_eq "below the budget the run repairs" \
  "repair" "$(repair_mode main "$first_repair")"

second_repair="$(commit_as "$REPAIR_AUTHOR_EMAIL" app.kt)"
assert_eq "at the budget the run only comments" \
  "comment" "$(repair_mode main "$second_repair")"

echo "push_refusal"

git checkout -q -B claude/fix "$failed_sha"
assert_eq "no new commit means there is nothing to push" \
  "no repair commit" "$(push_refusal "$failed_sha" "$failed_sha")"

good_repair="$(commit_as "$REPAIR_AUTHOR_EMAIL" app.kt)"
assert_eq "one repair commit on top of the failed commit may be pushed" \
  "" "$(push_refusal "$failed_sha" "$good_repair")"

git checkout -q -B rewritten "$base_sha"
rewritten="$(commit_as "$REPAIR_AUTHOR_EMAIL" app.kt)"
assert_eq "a commit that does not descend from the failed commit is refused" \
  "history rewritten" "$(push_refusal "$failed_sha" "$rewritten")"

git checkout -q -B foreign "$failed_sha"
commit_as "$REPAIR_AUTHOR_EMAIL" app.kt >/dev/null
foreign="$(commit_as "$human" app.kt)"
assert_eq "a commit by anyone but the repair identity is refused" \
  "commit not authored by the repair identity" "$(push_refusal "$failed_sha" "$foreign")"

slow_git_log_refusal() (
  git() {
    if [ "$1" != "log" ]; then command git "$@"; return; fi
    command git "$@" | while IFS= read -r line; do echo "$line" || return 1; sleep 0.1; done
  }
  push_refusal "$1" "$2" 2>/dev/null
)

assert_eq "a foreign commit is refused while git is still writing the log" \
  "commit not authored by the repair identity" "$(slow_git_log_refusal "$failed_sha" "$foreign")"

git checkout -q -B workflow "$failed_sha"
mkdir -p .github/workflows
workflow="$(commit_as "$REPAIR_AUTHOR_EMAIL" .github/workflows/ci.yml)"
assert_eq "a repair that touches .github is refused" \
  "repair touches CI configuration" "$(push_refusal "$failed_sha" "$workflow")"

git checkout -q -B non-ascii "$failed_sha"
mkdir -p .github/workflows
non_ascii="$(commit_as "$REPAIR_AUTHOR_EMAIL" .github/workflows/résumé.yml)"
assert_eq "a repair that adds a non-ascii file under .github is refused" \
  "repair touches CI configuration" "$(push_refusal "$failed_sha" "$non_ascii")"

git checkout -q -B scripts-ci "$failed_sha"
mkdir -p scripts/ci
scripts_ci="$(commit_as "$REPAIR_AUTHOR_EMAIL" scripts/ci/repair-guard.sh)"
assert_eq "a repair that touches scripts/ci is refused" \
  "repair touches CI configuration" "$(push_refusal "$failed_sha" "$scripts_ci")"

for guarded in .claude/settings.json .claude/skills/c-bump-version/scripts/bump-version.sh .mcp.json \
  scripts/security/agent-sandbox-check.sh .githooks/pre-commit Makefile code/ms/ms-ui/Makefile \
  code/ms/ms-ui/scripts/test-changed.mjs; do
  git checkout -q -B guarded-path "$failed_sha"
  mkdir -p "$(dirname "$guarded")"
  guarded_tip="$(commit_as "$REPAIR_AUTHOR_EMAIL" "$guarded")"
  assert_eq "a repair that touches ${guarded} is refused" \
    "repair touches CI configuration" "$(push_refusal "$failed_sha" "$guarded_tip")"
done

git checkout -q -B source-only "$failed_sha"
mkdir -p code/ms/ms-ui/src
source_only="$(commit_as "$REPAIR_AUTHOR_EMAIL" code/ms/ms-ui/src/Makefile.ts)"
assert_eq "a repair of a source file whose name only contains Makefile is allowed" \
  "" "$(push_refusal "$failed_sha" "$source_only")"

git checkout -q -B with-workflow "$failed_sha"
mkdir -p .github/workflows
with_workflow="$(commit_as "$human" .github/workflows/pr-test.yml)"
mkdir -p docs-moved
git mv .github/workflows/pr-test.yml docs-moved/pr-test.yml
git -c user.name=bot -c user.email="$REPAIR_AUTHOR_EMAIL" commit -q -m "move workflow"
moved_out="$(git rev-parse HEAD)"
assert_eq "a repair that moves a workflow out of .github is refused" \
  "repair touches CI configuration" "$(push_refusal "$with_workflow" "$moved_out")"

commit_message_as_bot() {
  local message="$1"
  echo "$RANDOM" >> app.kt
  git add app.kt
  git -c user.name=bot -c user.email="$REPAIR_AUTHOR_EMAIL" commit -q -m "$message"
  git rev-parse HEAD
}

for flag in "[skip-tests]" "[skip-test]" "[skip-e2e]" "[skip-journey]" "[skip ci]" "[ci skip]" "[no ci]" "[skip actions]" "[actions skip]" "[Skip CI]"; do
  git checkout -q -B "skip-flag" "$failed_sha"
  flagged="$(commit_message_as_bot "fix(ms-api): repair the build

${flag}")"
  assert_eq "a repair whose message carries ${flag} is refused" \
    "repair disables CI" "$(push_refusal "$failed_sha" "$flagged")"
done

git checkout -q -B early-skip-flag "$failed_sha"
early_flag="$(commit_message_as_bot "fix(ms-api): repair the build [skip ci]

a body that follows the flag")"
assert_eq "a skip flag is refused while git is still writing the log" \
  "repair disables CI" "$(slow_git_log_refusal "$failed_sha" "$early_flag")"

git checkout -q -B skip-trailer "$failed_sha"
trailer="$(commit_message_as_bot "fix(ms-api): repair the build

skip-checks: true")"
assert_eq "a repair with a skip-checks trailer is refused" \
  "repair disables CI" "$(push_refusal "$failed_sha" "$trailer")"

echo
echo "passed: ${pass_count}  failed: ${fail_count}"
[ "$fail_count" -eq 0 ]
