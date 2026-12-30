#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
cd "$work_dir" || exit 1
git init -q -b main .
repair_bot="github-actions[bot]@users.noreply.github.com"
printf 'aaa\tada@example.com\nbbb\t%s\nccc\t%s\n' "$repair_bot" "$repair_bot" > repaired.tsv
printf 'aaa\tada@example.com\nddd\t41898282+github-actions[bot]@users.noreply.github.com\n' > clean.tsv

retro() {
  bash "${tests_dir}/../retro.sh" "$@"
}

commit() {
  local file="$1" email="${2:-$repair_bot}"
  mkdir -p "$(dirname "$file")"
  echo "$RANDOM" >> "$file"
  git add "$file"
  git -c user.name=x -c user.email="$email" -c core.hooksPath=/dev/null commit -q -m "${3:-test(all): learn}"
}

echo "what is worth a look"
assert_eq "a repaired pull request" "repaired" "$(retro cause 7 claude/orders repaired.tsv)"
assert_eq "and which commits repaired it" "bbb ccc" "$(retro repairs repaired.tsv | xargs)"
assert_eq "a revert after a rollback" "rolled_back" "$(retro cause 8 claude/revert-pr-7 clean.tsv)"
assert_eq "a pull request that went well teaches nothing" "none" "$(retro cause 9 claude/orders clean.tsv)"
assert_eq "a retro never starts a retro" "none" "$(retro cause 10 claude/retro-7 repaired.tsv)"
commit README.md ada@example.com
git update-ref refs/remotes/origin/claude/retro-7 HEAD
assert_eq "nothing is studied twice" "none" "$(retro cause 7 claude/orders repaired.tsv)"

echo "what it may change"
proposal() {
  git checkout -q -B proposal main
  commit "$@"
  retro refusal main proposal
}
assert_eq "a test of a project" "" "$(proposal code/sf/sf-worker/internal/order_test.go)"
assert_eq "a rule of a project" "" "$(proposal code/sf/sf-api/AGENTS.md)"
assert_eq "a rule of the repository" "" "$(proposal AGENTS.md)"
assert_eq "a lesson" "" "$(proposal tasks/lessons.md)"
assert_has "not the product" "may only add tests and rules" "$(proposal code/sf/sf-api/src/main/A.kt)"
assert_has "not even where a stack keeps both" "may only add tests and rules" "$(proposal code/sf/sf-worker/internal/order.go)"
assert_has "not another document" "it changes doc/a.md" "$(proposal doc/a.md)"
assert_has "not the factory" "touches CI configuration" "$(proposal factory/tests/a.test.mjs)"
assert_has "not as somebody else" "not authored by" "$(proposal AGENTS.md ada@example.com)"
assert_has "not past the checks" "disables CI" "$(proposal AGENTS.md "$repair_bot" "docs(all): learn [skip ci]")"

echo "what a person sees"
proposal AGENTS.md > /dev/null
assert_eq "a rule is a document" "docs(all): learn from pull request 7" "$(retro title 7 main proposal)"
proposal code/sf/sf-worker/internal/order_test.go > /dev/null
assert_eq "a test is a test" "test(all): learn from pull request 7" "$(retro title 7 main proposal)"
echo "Nobody tested an empty cart." > text.md
body="$(retro body 7 rolled_back text.md)"
assert_has "why it is there" "broke production" "$body"
assert_has "what was found" "Nobody tested an empty cart." "$body"
assert_has "and that no manual step is left" "## Manual steps" "$body"
assert_eq "its branch is one an agent may push" "claude/retro-7" "$(retro branch 7)"

finish
