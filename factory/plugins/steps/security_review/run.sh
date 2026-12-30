#!/usr/bin/env bash

set -uo pipefail

. "${FACTORY_ROOT}/scripts/ci/step-kit.sh"

report="$(bash "${FACTORY_ROOT}/scripts/agent/security.sh" "$(input .base)...$(input .head)" | head -c 60000)"
if [[ -z "$report" ]]; then
  answer pass
elif grep -q '\[Blocker\]' <<< "$report"; then
  answer warn "The security review found a blocker. Read its comment before you approve." comment "$report"
else
  answer pass "" comment "$report"
fi
