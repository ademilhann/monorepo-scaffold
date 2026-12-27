#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "$0")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../tested-suites.sh"
work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
passed=0
failed=0

assert_equals() {
  local name="$1" expected="$2" actual="$3"
  if [[ "$expected" == "$actual" ]]; then
    passed=$((passed + 1))
    echo "  ok   ${name}"
  else
    failed=$((failed + 1))
    echo "  FAIL ${name}"
    echo "         expected: [${expected}]"
    echo "         actual:   [${actual}]"
  fi
}

commit_all() {
  git add -A
  git -c user.name=t -c user.email=t@example.com -c commit.gpgsign=false commit -q --no-verify -m "$1"
}

write_pom() {
  printf '<project>\n    <parent>\n        <version>4.1.2</version>\n    </parent>\n    <version>%s</version>\n    <kotlin>%s</kotlin>\n</project>\n' \
    "$1" "$2" > code/ms/ms-api/pom.xml
}

write_package() {
  printf '{\n  "version": "2.0.0",\n  "adminVersion": "%s",\n  "webVersion": "%s",\n  "react": "%s"\n}\n' \
    "$1" "$2" "$3" > code/ms/ms-ui/package.json
}

passed_suite() {
  bash "$script_under_test" passed "$1" "$records" 2> /dev/null
}

reset_to_tested() {
  git reset -q --hard tested
}

cd "$work_dir" || exit 1
git init -q .
git config core.hooksPath /dev/null
mkdir -p code/ms/ms-api/src code/ms/ms-ui/src k8s doc
write_pom 2.1.97 2.4
write_package dev dev 19
echo one > code/ms/ms-api/src/a.kt
echo one > code/ms/ms-ui/src/a.ts
echo 24 > .nvmrc
commit_all tested
git tag tested

records="$(bash "$script_under_test" record ms-api ms-ui | xargs)"
assert_equals "every suite is recorded" "2" "$(wc -w <<< "$records" | tr -d ' ')"
assert_equals "a status description can hold every record" "true" "$([[ ${#records} -le 140 ]] && echo true)"
assert_equals "the same content passed" "true" "$(passed_suite ms-api)"

write_pom 2.14.2 2.4
write_package 2.12.0 dev 19
echo changelog > doc/ms-api.md
echo version > k8s/api.yml
commit_all release
assert_equals "a release bump keeps the api result" "true" "$(passed_suite ms-api)"
assert_equals "a release bump keeps the admin result" "true" "$(passed_suite ms-ui)"
assert_equals "a release bump keeps the web result" "true" "$(passed_suite ms-ui)"

reset_to_tested
echo two > code/ms/ms-api/src/a.kt
commit_all "another pr changes the api"
assert_equals "changed api code runs its tests again" "false" "$(passed_suite ms-api)"
assert_equals "changed api code keeps the ui result" "true" "$(passed_suite ms-ui)"

reset_to_tested
echo new > code/ms/ms-ui/src/b.ts
commit_all "another pr adds a ui file"
assert_equals "a new ui file runs the e2e tests again" "false" "$(passed_suite ms-ui)"

reset_to_tested
git mv code/ms/ms-api/src/a.kt code/ms/ms-api/src/b.kt
commit_all "rename"
assert_equals "a renamed file runs the tests again" "false" "$(passed_suite ms-api)"

reset_to_tested
write_pom 2.1.97 2.5
commit_all "dependency"
assert_equals "a changed api dependency runs the tests again" "false" "$(passed_suite ms-api)"

reset_to_tested
sed -i.bak 's/4.1.2/4.2.0/' code/ms/ms-api/pom.xml && rm code/ms/ms-api/pom.xml.bak
commit_all "parent"
assert_equals "a changed parent version runs the tests again" "false" "$(passed_suite ms-api)"

reset_to_tested
write_package dev dev 20
commit_all "ui dependency"
assert_equals "a changed ui dependency runs the tests again" "false" "$(passed_suite ms-ui)"

reset_to_tested
echo 26 > .nvmrc
commit_all "node"
assert_equals "another node version runs the e2e tests again" "false" "$(passed_suite ms-ui)"

reset_to_tested
all_records="$records"
records=""
assert_equals "nothing recorded runs the tests" "false" "$(passed_suite ms-api)"
records="ms-api="
assert_equals "an empty fingerprint runs the tests" "false" "$(passed_suite ms-api)"
records="${all_records#* }"
assert_equals "another suite's record does not count" "false" "$(passed_suite ms-api)"

assert_equals "entries keeps known records only" "$all_records" \
  "$(bash "$script_under_test" entries <<< "x=1 ${all_records} \$(id) ms-api=zz")"
assert_equals "entries of a line per record" "$all_records" \
  "$(tr ' ' '\n' <<< "$all_records" | bash "$script_under_test" entries)"
assert_equals "entries of nothing is empty" "" "$(bash "$script_under_test" entries < /dev/null)"

git rm -q code/ms/ms-api/pom.xml
commit_all "no manifest"
records="$all_records"
assert_equals "a missing manifest never counts as passed" "" "$(passed_suite ms-api)"
assert_equals "an unknown suite is an error" "" "$(passed_suite nope)"

echo
echo "passed: ${passed}  failed: ${failed}"
[[ "$failed" -eq 0 ]]
