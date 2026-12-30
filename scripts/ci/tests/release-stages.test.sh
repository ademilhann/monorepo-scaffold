#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/assert.sh"
script="${tests_dir}/../release-stages.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
echo '{"unit":"sf-api","stage":"live","version":"2.0.0"}' > "${work_dir}/sf-api.json"
echo 'broken' > "${work_dir}/sf-ui-web.json"
echo '{"unit":"sf-api","stage":"live"}' > "${work_dir}/sf-ui-admin.json"

stages="$(bash "$script" collect "$work_dir" "sf-api sf-ui-web sf-ui-admin sf-mobile")"
assert_eq "a noted stage is read" "sf-api" "$(bash "$script" units "$stages" live)"
assert_eq "a missing, broken or foreign note counts as waiting" "sf-ui-web sf-ui-admin sf-mobile" \
  "$(bash "$script" units "$stages" waiting)"
assert_eq "several stages can be asked for" "sf-api sf-ui-web sf-ui-admin sf-mobile" \
  "$(bash "$script" units "$stages" "live waiting")"
assert_eq "backends go first" '["sf-api"]' "$(bash "$script" wave "sf-ui-web sf-api sf-mobile" 1)"
assert_eq "apps follow" '["sf-ui-web"]' "$(bash "$script" wave "sf-ui-web sf-api sf-mobile" 2)"
assert_eq "mobile goes last" '["sf-mobile"]' "$(bash "$script" wave "sf-ui-web sf-api sf-mobile" 3)"
assert_eq "an empty wave is an empty matrix" '[]' "$(bash "$script" wave "sf-ui-web" 1)"

finish
