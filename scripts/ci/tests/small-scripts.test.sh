#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/assert.sh"
work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT

echo "changed-projects"
changed() {
  printf '%s\n' "$@" | bash "${tests_dir}/../changed-projects.sh"
}
assert_has "a docs change has no project" "has_projects=false" "$(changed doc/README.md)"
assert_eq "a change names its project" \
  'projects=[{"name":"sf-api","path":"code/sf/sf-api","shares_with":""}]' "$(changed code/sf/sf-api/pom.xml | head -1)"
assert_has "a change of the shared kernel checks the mobile app too" \
  '{"name":"sf-mobile","path":"code/sf/sf-mobile","shares_with":"code/sf/sf-ui"}' "$(changed code/sf/sf-ui/src/common/core/a.ts)"
assert_lacks "a change of one web app does not" "sf-mobile" "$(changed code/sf/sf-ui/src/ui/web/a.tsx)"

echo "analysis-comment"
comment() {
  printf '%s' "$1" > "${work_dir}/comment.md"
  bash "${tests_dir}/../analysis-comment.sh" "${work_dir}/comment.md"
}
fake_token="ghp_$(printf 'a%.0s' {1..30})"
assert_eq "a comment is posted as it is" "The test was wrong." "$(comment "The test was wrong.")"
assert_has "a token withholds the comment" "was withheld" "$(comment "see ${fake_token}")"
export AGENT_SECRETS=$'very-secret-value\nthe-other-secret\n'
assert_has "the secret of the agent withholds it" "was withheld" "$(comment "it is very-secret-value")"
assert_has "encoding it does not help" "was withheld" "$(comment "$(printf '%s' very-secret-value | base64)")"
assert_has "nor is the key of another tool posted" "was withheld" "$(comment "it is the-other-secret")"
assert_has "a repair that was not pushed is said" "was **not** pushed" \
  "$(PUSH_EXPECTED=true PUSH_OUTCOME=failure comment "Fixed.")"

finish
