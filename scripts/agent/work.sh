#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"
. "${SCRIPT_DIR}/run.sh"

if ! agent_available; then
  echo "::error::the command of $(agent_runner) is not installed" >&2
  exit 1
fi
work_with_agent "${1:?analyse, repair or develop}" "${2:-}" "${3:-$(factory .ci.agent.max_turns)}"
