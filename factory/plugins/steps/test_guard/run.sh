#!/usr/bin/env bash

set -uo pipefail

. "${FACTORY_ROOT}/scripts/ci/step-kit.sh"

report="$(bash "${FACTORY_ROOT}/scripts/ci/test-guard.sh" report "$(input .base_ref)" "$(input .head)")" || {
  answer warn "the tests could not be compared"
  exit
}
answer pass "" description "$report"
