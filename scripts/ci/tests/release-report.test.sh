#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/assert.sh"

stage() {
  jq -cn --arg unit "$1" --arg stage "$2" --arg version "${3:-}" --arg operation "${4:-}" \
    '{unit: $unit, stage: $stage, version: $version, operation: $operation}'
}

report() {
  local stages="$1"
  shift
  env -i PATH="$PATH" HOME="$HOME" FACTORY_FILE="$FACTORY_FILE" RUN_URL="https://run" BUMP=minor BEFORE=success \
    STAGES="$(jq -cs . <<< "$stages")" "$@" bash "${tests_dir}/../release-report.sh"
}

healthy="$(report "$(stage ms-api live 2.1.0; stage ms-mobile live 3.0.1.1 update)" \
  UNITS="ms-api ms-mobile" PROMOTE_MOBILE=success WATCH=success ROLLBACK=skipped)"
assert_has "a healthy release says it is done" "✅ **Released.**" "$healthy"
assert_has "each live app is named with its version" "- ✅ ms-api 2.1.0: live" "$healthy"
assert_has "the update reached everyone" "ms-mobile 3.0.1.1: the update is open to everyone (100%)" "$healthy"
assert_has "the watch was clean" "every app answers" "$healthy"
assert_lacks "an app that was not released is left out" "ms-ui-web" "$healthy"

assert_has "a docs pull request is only merged" "✅ **Merged.** There is nothing to release." "$(report "" UNITS="" BEFORE=skipped)"

broken="$(report "$(stage ms-api live)" UNITS="ms-api" WATCH=failure BROKEN="ms-api ms-ui-web" ROLLBACK=success \
  ROLLED_BACK="- ✅ ms-api: back on the previous version" MAIN_SUMMARY="https://pr/9")"
assert_has "a broken release says it was taken back" "❌ **The release was taken back.** Broken: ms-api, ms-ui-web" "$broken"
assert_has "it repeats what each app did" "back on the previous version" "$broken"
assert_has "it links the revert" "https://pr/9" "$broken"
assert_lacks "a rolled back app is not called live" ": live" "$broken"

assert_has "a failed deploy is named" "Broken: the deploy of ms-api" \
  "$(report "$(stage ms-api deploy)" UNITS="ms-api" WATCH=skipped ROLLBACK=success)"
silent="$(report "$(stage ms-api live)" UNITS="ms-api" WATCH=failure BROKEN=ms-api ROLLBACK=failure)"
assert_has "a failed rollback asks for help" "🚨 **The release is broken" "$silent"
assert_has "a rollback without details points at the run" "The workflow run has the details." "$silent"

blind="$(report "$(stage ms-mobile live 3.0.1.1 update)" UNITS=ms-mobile PROMOTE_MOBILE=skipped WATCH=failure ROLLBACK=skipped)"
assert_has "a watch that could not run is no success" "⚠️ **The release is not complete.**" "$blind"
assert_has "the update stays at its first share" "stays at 10% of the users" "$blind"

not_built="$(report "$(stage ms-api before-deploy; stage ms-ui-web waiting)" UNITS="ms-api ms-ui-web" WATCH=skipped ROLLBACK=skipped)"
assert_has "a failed build left production alone" "stopped in the tests or the build, production is unchanged" "$not_built"
assert_has "an app that waited for it says so" "- ⏭️ ms-ui-web: not released" "$not_built"
assert_has "it says how to go on" 'operation `deploy`' "$not_built"

assert_has "a store build names the stores" "App Store Connect" \
  "$(report "$(stage ms-mobile released 3.0.2 store)" UNITS=ms-mobile WATCH=skipped ROLLBACK=skipped PUBLISH_STORE=success)"
assert_has "a store build that did not start is a failure" "the store build did not start" \
  "$(report "$(stage ms-mobile released 3.0.2 store)" UNITS=ms-mobile WATCH=skipped ROLLBACK=skipped PUBLISH_STORE=failure)"
assert_has "a unit without a target is only released" "released, nothing to deploy" \
  "$(report "$(stage ms-api released 2.0.0)" UNITS=ms-api WATCH=skipped ROLLBACK=skipped)"
assert_has "a deploy nobody could follow asks for a look" "look at production" \
  "$(report "$(stage ms-api unknown)" UNITS=ms-api ROLLBACK=skipped)"
assert_has "an app without its release branch says so" "never reached its release branch" \
  "$(report "$(stage ms-api not-released)" UNITS=ms-api ROLLBACK=skipped)"
assert_has "a partial run released nothing" "Only a part of this run was started again" \
  "$(report "$(stage ms-api live)" UNITS=ms-api ATTEMPT=1 RUN_ATTEMPT=2)"
assert_has "a failed preparation is reported" "preparing the release failed" "$(report "" UNITS=ms-api BEFORE=failure)"

finish
