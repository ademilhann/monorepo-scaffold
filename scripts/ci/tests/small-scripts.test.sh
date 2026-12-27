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
  'projects=[{"name":"ms-api","path":"code/ms/ms-api","shares_with":""}]' "$(changed code/ms/ms-api/pom.xml | head -1)"
assert_has "a change of the shared kernel checks the mobile app too" \
  '{"name":"ms-mobile","path":"code/ms/ms-mobile","shares_with":"code/ms/ms-ui"}' "$(changed code/ms/ms-ui/src/common/core/a.ts)"
assert_lacks "a change of one web app does not" "ms-mobile" "$(changed code/ms/ms-ui/src/ui/web/a.tsx)"

echo "analysis-comment"
comment() {
  printf '%s' "$1" > "${work_dir}/comment.md"
  bash "${tests_dir}/../analysis-comment.sh" "${work_dir}/comment.md"
}
fake_token="ghp_$(printf 'a%.0s' {1..30})"
assert_eq "a comment is posted as it is" "The test was wrong." "$(comment "The test was wrong.")"
assert_has "a token withholds the comment" "was withheld" "$(comment "see ${fake_token}")"
export AGENT_SECRET="very-secret-value"
assert_has "the secret of the agent withholds it" "was withheld" "$(comment "it is very-secret-value")"
assert_has "encoding it does not help" "was withheld" "$(comment "$(printf '%s' "$AGENT_SECRET" | base64)")"
assert_has "a repair that was not pushed is said" "was **not** pushed" \
  "$(PUSH_EXPECTED=true PUSH_OUTCOME=failure comment "Fixed.")"

finish
