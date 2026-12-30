#!/usr/bin/env bash

set -uo pipefail

. "${FACTORY_ROOT}/scripts/ci/step-kit.sh"

guard="${FACTORY_ROOT}/scripts/ci/migration-guard.sh"
base="$(input .base_ref)"
folder="$(input .project.path)"
if [[ -z "$(find "$folder" -path '*/db/migration/*.sql' -not -path '*/node_modules/*' -print -quit)" ]]; then
  answer pass
  exit
fi

if ! bash "$guard" check "$base" HEAD; then
  answer fail "a migration that was released already is changed; add a new one instead"
  exit
fi
if [[ "$(bash "$guard" needs-test "$base" HEAD)" == "true" ]] && ! make -C "$folder" test-migration; then
  answer fail "the migration does not run on a database with data"
  exit
fi

breaking="$(bash "$guard" irreversible "$base" HEAD | paste -sd ',' -)"
if [[ -n "$breaking" ]]; then
  answer warn "${breaking} breaks the previous version; split it into two releases or tick [contract-migration]"
else
  answer pass
fi
