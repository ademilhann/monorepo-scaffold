#!/usr/bin/env bash

set -euo pipefail

ENV_PAIR='^(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$'
UNIT_SEPARATOR="__"

unquoted() {
  local value="$1"
  if [[ "$value" =~ ^\"(.*)\"$ || "$value" =~ ^\'(.*)\'$ ]]; then
    value="${BASH_REMATCH[1]}"
  fi
  printf '%s' "$value"
}

env_pairs() {
  local file="$1" line
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "$line" =~ $ENV_PAIR ]]; then
      printf '%s=%s\n' "${BASH_REMATCH[2]}" "$(unquoted "${BASH_REMATCH[3]}")"
    fi
  done < "$file"
}

unit_key() {
  tr '[:lower:]' '[:upper:]' <<< "$1" | sed -E 's/[^A-Z0-9]+/_/g'
}

load_pairs() {
  local file="$1" key pair name value
  key="$(unit_key "$2")"
  while IFS= read -r pair; do
    name="${pair%%=*}"
    value="${pair#*=}"
    [[ -n "$value" ]] || continue
    if [[ "$name" == *"$UNIT_SEPARATOR"* ]]; then
      [[ "${name%%"$UNIT_SEPARATOR"*}" == "$key" ]] || continue
      name="${name#*"$UNIT_SEPARATOR"}"
    fi
    export "${name}=${value}"
  done < <(env_pairs "$file")
}

report() {
  local file="$1" pair
  if [[ ! -f "$file" ]]; then
    echo "${file} does not exist; make env creates it"
    return 0
  fi
  echo "$file"
  while IFS= read -r pair; do
    if [[ -n "${pair#*=}" ]]; then
      echo "  set    ${pair%%=*}"
    else
      echo "  empty  ${pair%%=*}"
    fi
  done < <(env_pairs "$file")
}

main() {
  if [[ $# -eq 0 ]]; then
    echo "usage: with-env.sh local|deploy [<unit> <command...>]" >&2
    exit 2
  fi
  local root product file kind="$1"
  root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  . "${root}/scripts/lib/windows.sh"
  product="$(node "${root}/factory/bin/config.mjs" | jq -r .product.name)"
  file="${ENV_FOLDER:-${root}/.${product}}/${kind}.env"
  shift
  if [[ $# -eq 0 ]]; then
    report "$file"
    return 0
  fi
  load_pairs "$file" "$1"
  if [[ "$kind" == local && -n "${PORT:-}" ]]; then
    echo "$1 runs on http://localhost:${PORT}, the port in ${file#"${root}/"}" >&2
  fi
  shift
  exec "$@"
}

main "$@"
