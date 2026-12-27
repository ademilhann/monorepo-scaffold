#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/hook-input.sh"
read_hook_input
COMMAND="$(hook_command)"
[[ -z "$COMMAND" ]] && exit 0
. "${SCRIPT_DIR}/../lib/config.sh"

BLOCKED_COMMANDS=()
read_list BLOCKED_COMMANDS ".ci.security.blocked_commands[]"
for pattern in "${BLOCKED_COMMANDS[@]}"; do
  if grep -qiE -- "$pattern" <<< "$COMMAND"; then
    hook_block "BLOCKED: this command matches a pattern no agent may run: ${pattern}" \
      "The list is ci.security.blocked_commands in factory.yml. Ask the user to run it."
  fi
done
exit 0
