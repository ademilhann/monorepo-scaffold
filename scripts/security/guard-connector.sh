#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/hook-input.sh"
read_hook_input
. "${SCRIPT_DIR}/../lib/config.sh"

CLAUDE_TOOL='^mcp__([^_]+(_[^_]+)*)__(.+)$'

read_call() {
  TOOL="$(jq -r '.tool_name // ""' <<< "$HOOK_INPUT")"
  SERVER="$(jq -r '.mcp_server_name // ""' <<< "$HOOK_INPUT")"
  if [[ -z "$SERVER" && "$TOOL" =~ $CLAUDE_TOOL ]]; then
    SERVER="${BASH_REMATCH[1]}"
    TOOL="${BASH_REMATCH[3]}"
  fi
}

answer() {
  factory --arg server "$SERVER" --arg tool "$TOOL" '
    .agents.connector_tools[$server] as $tools
    | if $tools == null or $tools == [] then "allowed"
      elif ($tools | index($tool)) then "allowed"
      else "refused" end'
}

read_call
[[ -n "$SERVER" && -n "$TOOL" ]] \
  || hook_block "BLOCKED: the guard cannot tell which service this call goes to."
case "$(answer)" in
  allowed) exit 0 ;;
  refused)
    hook_block "BLOCKED: ${TOOL} is not a tool agents may use on ${SERVER}." \
      "agents.connectors in factory.yml says who may read and who may write. Ask the user." ;;
  *) hook_block "BLOCKED: the guard could not read factory.yml." ;;
esac
