#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/hook-input.sh"
read_hook_input
PATHS="$(hook_paths)"
[[ -z "$PATHS" ]] && exit 0
. "${SCRIPT_DIR}/../lib/config.sh"

block() {
  hook_block "BLOCKED: editing a sensitive file is not allowed: $1" "Reason: $2" \
    "If this is intentional, the user must edit it."
}

is_dotenv() {
  case "$1" in
    *.example | *.sample | *.template) return 1 ;;
    .env | .env.*) return 0 ;;
  esac
  return 1
}

check_path() {
  local path="$1" pattern reason
  is_dotenv "${path##*/}" && block "$path" "dotenv file may contain secrets"
  while IFS=$'\t' read -r pattern reason; do
    [[ -n "$pattern" && "/${path#/}" == $pattern ]] && block "$path" "$reason"
  done < <(factory '.ci.security.protected_files[] | [.pattern, .reason] | @tsv')
}

while IFS= read -r path; do
  check_path "$path"
done <<< "$PATHS"
exit 0
