#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/windows.sh"

CLOSING_KEYWORD='(close[sd]?|fix(e[sd])?|resolve[sd]?)'

marker() {
  echo "<!-- release-lock: $1 -->"
}

closes_issue() {
  grep -qiE "(^|[^[:alnum:]_])${CLOSING_KEYWORD}:?[[:space:]]+#$2([^0-9]|$)" "$1"
}

blocking_locks() {
  local body_file="$1" projects="$2" number locked project
  while IFS=$'\t' read -r number locked; do
    if closes_issue "$body_file" "$number"; then
      continue
    fi
    for project in $projects; do
      if [[ " ${locked} " == *" ${project} "* ]]; then
        echo "$number"
        break
      fi
    done
  done < <(jq -r '.[] | [.number, ((.body // "") | capture("<!-- release-lock: (?<apps>[^>]*) -->").apps)] | @tsv')
}

main() {
  case "${1:-}" in
    marker) marker "${2:?projects required}" ;;
    blocking) blocking_locks "${2:?PR body file required}" "${3:-}" ;;
    *)
      echo "usage: release-lock.sh marker <projects> | blocking <pr-body-file> <projects> < open-locks.json" >&2
      return 2
      ;;
  esac
}

[ -n "${RELEASE_LOCK_NO_MAIN:-}" ] || main "$@"
