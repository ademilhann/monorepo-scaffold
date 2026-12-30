#!/usr/bin/env bash

set -uo pipefail

. "${FACTORY_ROOT}/scripts/ci/step-kit.sh"

name="$(input .project.name)"
heading="$(factory .ci.release.manual_steps_heading)"
verdict="$(bash "${FACTORY_ROOT}/scripts/ci/red-proof.sh" run "$(input .base_ref)" "$(input .head)" "$name")"
case "$verdict" in
  not-compiled) reason="the changed tests do not compile on the old code, so the fix is not proven" ;;
  no-test) reason="a fix commit changes product code, but no test changed" ;;
  still-red) reason="the changed tests fail on the new code too" ;;
  not-red) reason="the changed tests also pass on the old code, so they do not prove the fix" ;;
  *) reason="" ;;
esac

waived="$(bash "${FACTORY_ROOT}/scripts/ci/release-gate.sh" waives-red-proof < "$(input .description)")"
if [[ "$(bash "${FACTORY_ROOT}/scripts/ci/red-proof.sh" passes "$verdict" "$waived")" != "true" ]]; then
  answer fail "${name}: ${reason}. Add such a test, or a '- [ ] [no-red-test] <reason>' box under '## ${heading}' and run this job again."
elif [[ -n "$reason" ]]; then
  answer warn "${name}: ${reason}"
else
  answer pass "red proof: ${verdict}"
fi
