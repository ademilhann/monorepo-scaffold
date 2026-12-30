#!/usr/bin/env bash

HOST="$(factory .repository.host)"
# shellcheck source=/dev/null
. "$(dirname "${BASH_SOURCE[0]}")/../../factory/plugins/hosts/${HOST}/host.sh"

host() {
  local action="$1"
  shift
  "${HOST}_${action}" "$@"
}

put() {
  local file="${FACTORY_OUTPUT:-${GITHUB_OUTPUT:-/dev/stdout}}"
  if [[ "$2" == *$'\n'* ]]; then
    printf '%s<<END_OF_VALUE\n%s\nEND_OF_VALUE\n' "$1" "$2" >> "$file"
  else
    printf '%s=%s\n' "$1" "$2" >> "$file"
  fi
}
