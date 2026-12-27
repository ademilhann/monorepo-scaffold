#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

REQUEST_TIMEOUT="$(factory .ci.smoke.request_timeout_seconds)"
DEFAULT_ATTEMPTS="$(factory .ci.smoke.attempts)"
DEFAULT_DELAY="$(factory .ci.smoke.delay_seconds)"

curl_fetch() {
  curl --fail --silent --show-error --max-time "$REQUEST_TIMEOUT" "$1"
}

is_positive_integer() {
  [[ "$1" =~ ^[1-9][0-9]*$ ]]
}

smoke_check() {
  local url="${1:-}" expect="${2:-}" attempts="${3:-$DEFAULT_ATTEMPTS}"
  local fetch="${SMOKE_FETCH:-curl_fetch}" delay="${SMOKE_DELAY:-$DEFAULT_DELAY}"
  local attempt body

  if [[ -z "$url" ]] || ! is_positive_integer "$attempts"; then
    echo "usage: smoke-check.sh <url> [expected-substring] [attempts]" >&2
    return 2
  fi

  for ((attempt = 1; attempt <= attempts; attempt++)); do
    if body="$("$fetch" "$url")" && [[ "$body" == *"$expect"* ]]; then
      echo "smoke ok: ${url} (attempt ${attempt}/${attempts})"
      return 0
    fi
    echo "smoke attempt ${attempt}/${attempts} failed: ${url}" >&2
    if ((attempt < attempts)); then
      sleep "$delay"
    fi
  done

  echo "smoke failed: ${url} never answered with [${expect}]" >&2
  return 1
}

[ -n "${SMOKE_CHECK_NO_MAIN:-}" ] || smoke_check "$@"
