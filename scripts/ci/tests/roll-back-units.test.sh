#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
cat > "${work_dir}/rollback" <<'SHIM'
case "$1 $2" in
  "live "*) echo "$LIVE" ;;
  "restore ms-hooks") exit 1 ;;
  "restore ms-worker") echo first ;;
  *) echo restored ;;
esac
SHIM
echo "ms-api 7 image:1" > "${work_dir}/versions"
export ROLLBACK_SCRIPT="${work_dir}/rollback"

roll_back() {
  bash "${tests_dir}/../roll-back-units.sh" "${work_dir}/versions"
}

assert_eq "apps go back before the backend they call" \
  "- ✅ ms-ui-web: back on the previous version
- ✅ ms-api: back on the previous version" "$(UNITS="ms-api ms-ui-web ms-mobile" roll_back)"
assert_has "a first release has nothing to go back to" "ms-worker: this was its first release" "$(UNITS=ms-worker roll_back)"
output="$(UNITS="ms-hooks ms-ui-web" roll_back)"
assert_eq "a unit that stays broken fails the rollback" "1" "$?"
assert_has "the others still go back" "✅ ms-ui-web" "$output"
assert_has "a breaking migration keeps the new version" "ms-api: not taken back" \
  "$(LIVE=new IRREVERSIBLE=ms-api UNITS=ms-api roll_back)"
assert_has "a deploy that kept the old version is an emergency" "a fix is needed now" \
  "$(LIVE=previous IRREVERSIBLE=ms-api UNITS=ms-api roll_back)"

finish
