#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="$(cd "${tests_dir}/.." && pwd)/revert-merge.sh"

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

repo="$(mktemp -d)"
trap 'rm -rf "$repo"' EXIT
migrations="code/sf/sf-api/src/main/resources/db/migration"
source_file="code/sf/sf-api/src/Order.kt"

save() {
  mkdir -p "$(dirname "$1")"
  printf '%s\n' "$2" > "$1"
}

commit_all() {
  git add -A
  git commit -qm "$1"
}

new_repo() {
  rm -rf "$repo"
  mkdir -p "$repo"
  cd "$repo" || exit 1
  git init -qb main
  git config user.name test
  git config user.email test@example.com
  git config commit.gpgsign false
  git config core.hooksPath /dev/null
  save "$source_file" "old"
  save "$migrations/V2__a.sql" "select 1;"
  commit_all "base"
}

revert_merge() {
  bash "$script_under_test" "$@" > /dev/null 2>&1
}

echo "a squash merge"
new_repo
save "$source_file" "new"
save "$migrations/V3__b.sql" "select 2;"
commit_all "feature"
merge="$(git rev-parse HEAD)"
save "README.md" "later work"
commit_all "later"
revert_merge "$merge" 41
assert_eq "is reverted" "0" "$?"
assert_eq "the code goes back" "old" "$(cat "$source_file")"
assert_eq "the applied migration stays" "select 2;" "$(cat "$migrations/V3__b.sql")"
assert_eq "later work stays" "later work" "$(cat README.md)"
assert_eq "one commit is added" "fix(all): roll back PR #41" "$(git log -1 --format=%s)"
assert_eq "nothing is left uncommitted" "" "$(git status --porcelain)"

echo "a merge commit"
new_repo
git switch -qc feature
save "$source_file" "new"
commit_all "feature"
git switch -q main
save "README.md" "main moved"
commit_all "main moved"
git merge -q --no-ff -m "merge" feature
revert_merge "$(git rev-parse HEAD)" 42
assert_eq "is reverted" "0" "$?"
assert_eq "the code goes back" "old" "$(cat "$source_file")"
assert_eq "main's own work stays" "main moved" "$(cat README.md)"

echo "a conflict"
new_repo
save "$source_file" "new"
commit_all "feature"
merge="$(git rev-parse HEAD)"
save "$source_file" "newer"
commit_all "later"
before="$(git rev-parse HEAD)"
revert_merge "$merge" 43
assert_eq "exits with 3" "3" "$?"
assert_eq "no commit is added" "$before" "$(git rev-parse HEAD)"
assert_eq "the working tree is clean" "" "$(git status --porcelain)"

echo "a release that only added a migration"
new_repo
save "$migrations/V3__b.sql" "select 2;"
commit_all "migration"
revert_merge "$(git rev-parse HEAD)" 44
assert_eq "leaves nothing to revert and exits with 4" "4" "$?"
assert_eq "the working tree is clean" "" "$(git status --porcelain)"

cd /
echo
echo "${pass_count} passed, ${fail_count} failed"
[[ "$fail_count" -eq 0 ]]
