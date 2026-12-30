#!/usr/bin/env bash

set -uo pipefail

. "${FACTORY_ROOT}/scripts/ci/step-kit.sh"

if git log --no-merges --format='%H' "$(input .base)..$(input .head)" | node "${FACTORY_ROOT}/factory/bin/commit-lint.mjs" --commits; then
  answer pass
else
  answer fail "a commit message breaks the rules under ci.commits in factory.yml; the lines above name it"
fi
