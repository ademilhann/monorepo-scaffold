#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"

PLACE="${1:?the folder of the skills}"
SHAPE="${2:-}"
SKILL="$(factory .agents.start_skill)"
FILE="${FACTORY_ROOT}/${PLACE}/${SKILL}/SKILL.md"

is_unattended() {
  [[ -n "${CI:-}" || -n "${AGENT_UNATTENDED:-}" ]]
}

if is_unattended || [[ -z "$SKILL" || ! -f "$FILE" ]]; then
  echo '{}'
  exit 0
fi

jq -n --rawfile skill "$FILE" --arg shape "$SHAPE" --arg place "$PLACE" '
  "This is your first skill. The others are in \($place); load one before you use it.\n\n\($skill)" as $text
  | if $shape == "--flat" then { additional_context: $text }
    else { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: $text } } end'
