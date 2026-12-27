#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/assert.sh"
script="${tests_dir}/../release-stages.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
echo '{"unit":"ms-api","stage":"live","version":"2.0.0"}' > "${work_dir}/ms-api.json"
echo 'broken' > "${work_dir}/ms-ui-web.json"
echo '{"unit":"ms-api","stage":"live"}' > "${work_dir}/ms-ui-admin.json"

stages="$(bash "$script" collect "$work_dir" "ms-api ms-ui-web ms-ui-admin ms-mobile")"
assert_eq "a noted stage is read" "ms-api" "$(bash "$script" units "$stages" live)"
assert_eq "a missing, broken or foreign note counts as waiting" "ms-ui-web ms-ui-admin ms-mobile" \
  "$(bash "$script" units "$stages" waiting)"
assert_eq "several stages can be asked for" "ms-api ms-ui-web ms-ui-admin ms-mobile" \
  "$(bash "$script" units "$stages" "live waiting")"
assert_eq "backends go first" '["ms-api"]' "$(bash "$script" wave "ms-ui-web ms-api ms-mobile" 1)"
assert_eq "apps follow" '["ms-ui-web"]' "$(bash "$script" wave "ms-ui-web ms-api ms-mobile" 2)"
assert_eq "mobile goes last" '["ms-mobile"]' "$(bash "$script" wave "ms-ui-web ms-api ms-mobile" 3)"
assert_eq "an empty wave is an empty matrix" '[]' "$(bash "$script" wave "ms-ui-web" 1)"

finish
