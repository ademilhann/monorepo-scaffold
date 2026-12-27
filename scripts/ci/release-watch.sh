#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

WATCH_ATTEMPTS="${WATCH_ATTEMPTS:-$(factory .ci.watch.attempts)}"
WATCH_RETRY_DELAY="${WATCH_RETRY_DELAY:-$(factory .ci.watch.delay_seconds)}"
BASELINE_ATTEMPTS="$(factory .ci.watch.baseline_attempts)"
REQUEST_TIMEOUT="$(factory .ci.smoke.request_timeout_seconds)"
WATCHED_ADDRESSES="$(factory '.units[] | select(.url != "" and .role != "mobile") | [.name, .url + .health.path, .health.expect] | @tsv')"

answers() {
  local url="$1" expect="$2" body
  body="$(curl --fail --silent --show-error --max-time "$REQUEST_TIMEOUT" "$url")" && [[ "$body" == *"$expect"* ]]
}

run_checks() {
  local name url expect
  while IFS=$'\t' read -r name url expect; do
    [[ -n "$name" ]] || continue
    if answers "$url" "$expect"; then
      echo "${name}=ok"
    else
      echo "${name}=fail"
    fi
  done <<< "$WATCHED_ADDRESSES"
}

value_of() {
  sed -n "s/^$1=//p" | head -1
}

baseline() {
  local attempt results
  for ((attempt = 1; attempt <= BASELINE_ATTEMPTS; attempt++)); do
    results="$(run_checks)"
    if ! grep -q '=fail$' <<< "$results" || ((attempt == BASELINE_ATTEMPTS)); then
      break
    fi
    sleep "$WATCH_RETRY_DELAY"
  done
  echo "$results"
}

failing_checks() {
  local watched="$1" results="$2" name failing=""
  for name in $watched; do
    if [[ "$(value_of "$name" <<< "$results")" == "fail" ]]; then
      failing+="${failing:+ }${name}"
    fi
  done
  echo "$failing"
}

watch_release() {
  local baseline_file="${1:-}"
  if [[ ! -f "$baseline_file" ]]; then
    echo "usage: release-watch.sh watch <baseline-file>" >&2
    return 2
  fi

  local watched attempt results broken
  watched="$(sed -n 's/=ok$//p' "$baseline_file")"
  for ((attempt = 1; attempt <= WATCH_ATTEMPTS; attempt++)); do
    results="$(run_checks)"
    echo "attempt ${attempt}/${WATCH_ATTEMPTS}: $(tr '\n' ' ' <<< "$results")" >&2
    broken="$(failing_checks "$watched" "$results")"
    if [[ -z "$broken" ]]; then
      return 0
    fi
    if ((attempt < WATCH_ATTEMPTS)); then
      sleep "$WATCH_RETRY_DELAY"
    fi
  done
  echo "::error::the release broke production: ${broken}" >&2
  echo "$broken"
  return 1
}

main() {
  case "${1:-}" in
    baseline) baseline ;;
    watch) watch_release "${2:-}" ;;
    *)
      echo "usage: release-watch.sh baseline | watch <baseline-file>" >&2
      return 2
      ;;
  esac
}

[ -n "${RELEASE_WATCH_NO_MAIN:-}" ] || main "$@"
