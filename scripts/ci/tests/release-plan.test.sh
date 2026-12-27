#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/assert.sh"
script="${tests_dir}/../release-plan.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export GIT_CONFIG_GLOBAL="${work_dir}/gitconfig"
git config --global user.name test
git config --global user.email test@example.com
git init --quiet -b main "${work_dir}/repo"
cd "${work_dir}/repo" || exit 1
git commit --quiet --allow-empty -m "feat: start"
merge_sha="$(git rev-parse HEAD)"

field() {
  sed -n "s/^$1=//p" <<< "$2"
}

both="$(printf 'code/ms/ms-api/src/main/A.kt\ncode/ms/ms-ui/src/ui/web/B.tsx\n')"
planned="$(bash "$script" plan <<< "$both")"
assert_eq "every touched unit ships" "ms-api ms-ui-web" "$(field units "$planned")"
assert_eq "the backend ships first" '["ms-api"]' "$(field wave1 "$planned")"
assert_eq "the app ships second" '["ms-ui-web"]' "$(field wave2 "$planned")"
assert_eq "nothing mobile ships" '[]' "$(field wave3 "$planned")"
assert_eq "the release is watched" "true" "$(field watched "$planned")"

docs="$(bash "$script" plan <<< "doc/README.md")"
assert_eq "a docs change is merged" "true" "$(field ready "$docs")"
assert_eq "it ships nothing" "" "$(field units "$docs")"
assert_eq "it is not watched" "false" "$(field watched "$docs")"

git update-ref refs/remotes/origin/release-ms-api "$merge_sha"
resumed="$(MODE=merged MERGE_SHA="$merge_sha" bash "$script" plan <<< "$both")"
assert_eq "a released backend is deployed again before its apps" "ms-api ms-ui-web" "$(field units "$resumed")"
assert_eq "it is not promoted again" '["ms-ui-web"]' "$(field pending "$resumed")"
git update-ref refs/remotes/origin/release-ms-ui-web "$merge_sha"
assert_eq "a finished release is not repeated" "ready=false" \
  "$(MODE=merged MERGE_SHA="$merge_sha" bash "$script" plan <<< "$both")"

assert_eq "a breaking migration marks its unit" "ms-api" \
  "$(bash "$script" irreversible "ms-api ms-ui-web" <<< "code/ms/ms-api/src/main/resources/db/migration/V2__x.sql: drop column")"
assert_eq "no finding marks nothing" "" "$(bash "$script" irreversible "ms-api" < /dev/null)"

finish
