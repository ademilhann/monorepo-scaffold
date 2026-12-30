#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/assert.sh"
RELEASE_ROLLBACK_NO_MAIN=1 . "${tests_dir}/../release-rollback.sh"
set +e

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
calls="${work_dir}/calls"

reset() {
  : > "$calls"
  deployed_now="8 ghcr.io/sf-api:2.1.0"
  restore_code=0
}

kubernetes_snapshot() { [[ -n "$deployed_now" ]] && echo "$deployed_now"; }
railway_snapshot() { echo "ghcr.io/sf-worker:1.0.0"; }
coolify_snapshot() { echo "none"; }
kubernetes_restore() { echo "$1|$2" >> "$calls"; return "$restore_code"; }

noted='sf-api 7 ghcr.io/sf-api:2.0.0
sf-hooks none'

reset
assert_eq "every deployed unit is noted, whatever its platform" \
  "sf-api 8 ghcr.io/sf-api:2.1.0
sf-worker ghcr.io/sf-worker:1.0.0
sf-hooks none
sf-tools 8 ghcr.io/sf-api:2.1.0
sf-ui-admin 8 ghcr.io/sf-api:2.1.0
sf-ui-web 8 ghcr.io/sf-api:2.1.0" "$(snapshot_units)"
assert_eq "a list limits the notes, and mobile has none" "sf-worker ghcr.io/sf-worker:1.0.0" "$(snapshot_units "sf-worker sf-mobile")"
deployed_now=""
snapshot_units > /dev/null 2>&1
assert_eq "a version that cannot be read stops the release" "1" "$?"

reset
assert_eq "a unit on another image goes back" "restored" "$(restore_unit sf-api <<< "$noted" 2> /dev/null)"
assert_eq "to the noted version" "sf-api|7 ghcr.io/sf-api:2.0.0" "$(cat "$calls")"

reset
deployed_now="9 ghcr.io/sf-api:2.0.0"
assert_eq "a unit that already runs the noted image is left alone" "unchanged" "$(restore_unit sf-api <<< "$noted")"
assert_eq "and nothing is called" "" "$(cat "$calls")"
assert_eq "a unit the deploy itself took back is told apart" "previous" "$(live_version sf-api <<< "$noted")"

reset
assert_eq "a unit on the new image is told apart" "new" "$(live_version sf-api <<< "$noted")"
assert_eq "a unit that was never deployed has nothing to go back to" "first" "$(restore_unit sf-hooks <<< "$noted")"

reset
restore_code=1
restore_unit sf-api <<< "$noted" > /dev/null 2>&1
assert_eq "a failed restore fails" "1" "$?"
restore_unit sf-ui-web <<< "$noted" > /dev/null 2>&1
assert_eq "a unit missing from the notes fails" "1" "$?"

finish
