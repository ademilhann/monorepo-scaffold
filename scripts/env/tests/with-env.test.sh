#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/../../ci/tests/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export ENV_FOLDER="$work_dir"

with_env() {
  bash "${tests_dir}/../with-env.sh" "$@"
}

cat > "${work_dir}/local.env" <<'ENV'
# a comment
MS_API__PORT=9080
MS_WORKER__PORT=9081
export SHARED="two words"
EMPTY=
ENV

assert_eq "a value with a unit prefix reaches that unit without the prefix" "9080" \
  "$(with_env local ms-api bash -c 'echo "$PORT"')"
assert_eq "another unit gets its own value" "9081" "$(with_env local ms-worker bash -c 'echo "$PORT"')"
assert_has "it says where the unit runs" "ms-api runs on http://localhost:9080" "$(with_env local ms-api true 2>&1)"
assert_eq "a value without a prefix reaches every unit, unquoted" "two words" \
  "$(with_env local ms-ui-web bash -c 'echo "$SHARED"')"
assert_eq "an empty value does not hide one of the shell" "kept" \
  "$(EMPTY=kept with_env local ms-api bash -c 'echo "$EMPTY"')"
assert_eq "without a file the command still runs" "ran" "$(with_env deploy ms-api echo ran)"
with_env local ms-api bash -c 'exit 7'
assert_eq "the exit code is the command's own" "7" "$?"

listed="$(with_env local)"
assert_has "the report names what is set" "set    SHARED" "$listed"
assert_has "and what is empty" "empty  EMPTY" "$listed"
assert_lacks "but never a value" "two words" "$listed"

finish
