#!/usr/bin/env bash

set -uo pipefail

. "${FACTORY_ROOT}/scripts/ci/step-kit.sh"

pattern="$(factory .ci.branches.allowed_pattern)"
branch="$(input .branch)"
if grep -qE "$pattern" <<< "$branch"; then
  answer pass
else
  answer fail "branch '${branch}' does not match ${pattern} (ci.branches.allowed_pattern in factory.yml)"
fi
