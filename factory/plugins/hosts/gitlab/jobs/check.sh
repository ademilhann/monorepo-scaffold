#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

export NAME="${1:?project required}"
PROJECT="$(project "$NAME" .path)"
export PROJECT
shared="$(project "$NAME" '.shares_with // ""')" || shared=""
status=0

if [[ "$SKIP_TESTS" == "true" ]]; then
  echo "[skip-tests] on the head commit, nothing runs"
  exit 0
fi

tests="test-unit"
if [[ "$RISK" == "$(factory .ci.pull_requests.full_tests_on)" && "$SKIP_JOURNEY" != "true" ]]; then
  tests="test"
fi

[[ -z "$shared" ]] || make -C "$(project "$shared" .path)" install || exit 1
make -C "$PROJECT" install || exit 1
make -C "$PROJECT" arch-check || status=1
if make -C "$PROJECT" "$tests"; then
  [[ "$tests" != "test" ]] || bash "${CI_SCRIPTS}/tested-suites.sh" record "$NAME" > "${NOTES}/suite-${NAME}.txt" || true
else
  status=1
fi
bash "${JOBS_DIR}/steps.sh" project || status=1
if ((status == 0)); then
  mkdir -p "${NOTES}/passed"
  touch "${NOTES}/passed/${NAME}"
fi
exit "$status"
