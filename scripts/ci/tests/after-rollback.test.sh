#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source_dir="$(cd "${tests_dir}/../../.." && pwd)"
. "${tests_dir}/assert.sh"
. "${tests_dir}/paper-host.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export GIT_CONFIG_GLOBAL="${work_dir}/gitconfig" PAPER="${work_dir}/paper"
git config --global user.name test
git config --global user.email test@example.com
git config --global init.defaultBranch main

shop="${work_dir}/shop"
mkdir -p "$shop" "$PAPER"
cp -R "${source_dir}/factory" "${source_dir}/scripts" "$shop"
cp "${source_dir}/factory/tests/fixture.yml" "${shop}/factory.yml"
install_paper_host "$shop"
echo '[]' > "${PAPER}/locks.json"
: > "${PAPER}/calls"

git init --quiet --bare "${work_dir}/origin.git"
git init --quiet "${work_dir}/repo"
cd "${work_dir}/repo" || exit 1
git remote add origin "${work_dir}/origin.git"
echo one > price.txt && git add -A && git commit --quiet -m "feat: start"
echo two > price.txt && git commit --quiet -am "feat: new price"
git push --quiet origin main

export FACTORY_OUTPUT="${work_dir}/output" PR_NUMBER=7 UNITS="sf-api" REASON="sf-api" SUMMARY="- sf-api is back" IRREVERSIBLE=""
MERGE_SHA="$(git rev-parse HEAD)"
export MERGE_SHA

after_rollback() {
  : > "$FACTORY_OUTPUT"
  bash "${shop}/scripts/ci/after-rollback.sh" "$@" > "${work_dir}/said" 2>&1
}

output() {
  sed -n "s/^$1=//p" "$FACTORY_OUTPUT"
}

calls() {
  grep -c -- "$1" "${PAPER}/calls"
}

echo "lock"
after_rollback lock
assert_eq "a lock is opened" "1" "$(calls 'open_lock Release lock: #7 was taken back')"
assert_eq "it names the units, so the gate can read them" "1" "$(grep -c '<!-- release-lock: sf-api -->' "${PAPER}/lock.md")"
assert_eq "its number is handed on" "31" "$(output number)"
echo '[{"number": 30, "title": "Release lock: #7 was taken back", "url": "https://paper/30"}]' > "${PAPER}/locks.json"
after_rollback lock
assert_eq "a second rollback keeps the first lock" "30 1" "$(output number) $(calls 'comment_lock 30')"

echo "revert"
after_rollback revert
assert_eq "the revert is pushed" "pushed" "$(output result)"
assert_eq "and brings the old code back" "one" "$(git show origin/claude/revert-pr-7:price.txt)"
git switch --quiet main
IRREVERSIBLE=sf-api after_rollback revert
assert_eq "a database that cannot go back gets none" "irreversible" "$(output result)"

echo "open"
LOCK=30 after_rollback open
assert_eq "the pull request is opened" "https://paper/pull/32" "$(output url)"
assert_eq "its merge closes the lock" "1" "$(grep -c '^Closes #30$' "${PAPER}/revert.md")"

echo "outcome"
LOCK=30 LOCK_URL=https://paper/30 RESULT=conflict PR_URL="" after_rollback outcome
assert_has "says why there is no revert" "conflicts with later work" "$(cat "$FACTORY_OUTPUT")"
LOCK="" LOCK_URL="" RESULT=pushed PR_URL=https://paper/pull/32 after_rollback outcome
assert_has "says when the lock is missing" "could not be opened" "$(cat "$FACTORY_OUTPUT")"

finish
