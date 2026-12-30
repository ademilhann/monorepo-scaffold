#!/usr/bin/env bash

. "${FACTORY_ROOT:?}/scripts/lib/config.sh"

input() {
  jq -r "$1 // \"\"" "$STEP_INPUT"
}

answer() {
  local verdict="$1" message="${2:-}" part="${3:-}" text="${4:-}"
  jq -n --arg verdict "$verdict" --arg message "$message" --arg part "$part" --arg text "$text" \
    '{verdict: $verdict, message: $message} + (if $part == "" then {} else {($part): $text} end)' > "$STEP_OUTPUT"
}
