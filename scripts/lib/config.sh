#!/usr/bin/env bash

FACTORY_ROOT="${FACTORY_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"

. "${FACTORY_ROOT}/scripts/lib/windows.sh"

load_factory() {
  [[ -n "${FACTORY_JSON:-}" ]] && return 0
  FACTORY_JSON="$(node "${FACTORY_ROOT}/factory/bin/config.mjs")" || return 1
  is_windows || export FACTORY_JSON
}

load_factory || {
  echo "factory.yml could not be read; run make factory-check" >&2
  exit 1
}

factory() {
  jq -r "$@" <<< "$FACTORY_JSON"
}

unit() {
  local name="$1" filter="$2"
  jq -er --arg name "$name" ".units[] | select(.name == \$name) | ${filter}" <<< "$FACTORY_JSON"
}

project() {
  local name="$1" filter="$2"
  jq -er --arg name "$name" ".projects[] | select(.name == \$name) | ${filter}" <<< "$FACTORY_JSON"
}

matches_any() {
  local value="$1" pattern
  shift
  for pattern in "$@"; do
    [[ "$value" == $pattern ]] && return 0
  done
  return 1
}

read_list() {
  local target="$1" line
  eval "$target=()"
  while IFS= read -r line; do
    [[ -n "$line" ]] && eval "$target+=(\"\$line\")"
  done < <(factory "$2")
}
