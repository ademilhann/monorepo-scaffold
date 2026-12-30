#!/usr/bin/env bash

set -uo pipefail

. "${FACTORY_ROOT}/scripts/ci/step-kit.sh"

answer pass "" comment "$(bash "${FACTORY_ROOT}/scripts/agent/digest.sh" "$(input .base)" "$(input .head)" | head -c 60000)"
