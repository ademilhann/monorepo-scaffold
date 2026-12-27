#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/assert.sh"
RELEASE_WATCH_NO_MAIN=1 . "${tests_dir}/../release-watch.sh"
set +e

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
calls="${work_dir}/calls"
unreachable="${work_dir}/unreachable"
baseline_file="${work_dir}/baseline"

curl() {
  local url="${*: -1}"
  echo "$url" >> "$calls"
  grep -qxF "$url" "$unreachable" && return 22
  case "$url" in
    */_monitoring/ready) echo OK ;;
    */version.json) echo '{"version":"2.12.0"}' ;;
    *) return 22 ;;
  esac
}

reset() {
  : > "$calls"
  : > "$unreachable"
  WATCH_ATTEMPTS=4 WATCH_RETRY_DELAY=0
  printf '%s=ok\n' ms-api ms-worker ms-hooks ms-tools ms-ui-admin ms-ui-web > "$baseline_file"
}

calls_to() {
  grep -c "^$1" "$calls"
}

web="https://web.ms.example/version.json"
api="https://api.ms.example/_monitoring/ready"

reset
assert_eq "every app with an address is checked" "ms-api=ok ms-worker=ok ms-hooks=ok ms-tools=ok ms-ui-admin=ok ms-ui-web=ok" \
  "$(baseline 2> /dev/null | xargs)"

reset
echo "$web" > "$unreachable"
assert_eq "an app that is already broken is noted" "ms-ui-web=fail" "$(baseline 2> /dev/null | grep web)"
assert_eq "it is tried three times first" "3" "$(calls_to "$web")"

reset
watch_release "$baseline_file" > /dev/null 2>&1
assert_eq "a release whose apps answer passes" "0" "$?"
assert_eq "the watch ends as soon as every app answers" "1" "$(calls_to "$api")"

reset
echo "$web" > "$unreachable"
output="$(watch_release "$baseline_file" 2> /dev/null)"
assert_eq "an app that never answers fails the release" "1" "$?"
assert_eq "the broken app is named" "ms-ui-web" "$output"
assert_eq "every attempt is used first" "4" "$(calls_to "$api")"

reset
echo "$web" > "$unreachable"
sed -i.bak 's/ms-ui-web=ok/ms-ui-web=fail/' "$baseline_file"
watch_release "$baseline_file" > /dev/null 2>&1
assert_eq "an app that was broken before is not held against the release" "0" "$?"

watch_release "${work_dir}/missing" > /dev/null 2>&1
assert_eq "a missing baseline is a usage error" "2" "$?"

finish
