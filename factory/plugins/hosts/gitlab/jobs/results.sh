#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

result_of() {
  if [[ -f "${NOTES}/passed/$1" ]]; then
    echo "success"
  else
    echo "failure"
  fi
}

result_of_projects() {
  local name
  [[ -n "$CHANGED_PROJECTS" && "$SKIP_TESTS" != "true" ]] || { echo "skipped"; return; }
  for name in $CHANGED_PROJECTS; do
    [[ "$(result_of "$name")" == "success" ]] || { echo "failure"; return; }
  done
  echo "success"
}

if [[ ! -f "${NOTES}/prepare.env" ]]; then
  echo "The job prepare did not finish, so nothing is known about this change." >&2
  exit 1
fi
has_projects=true
[[ -n "$CHANGED_PROJECTS" ]] || has_projects=false
flows="skipped"
[[ "$FLOWS" != "true" ]] || flows="$(result_of flows)"
checks="$(result_of_projects)"
verdict="$(bash "${CI_SCRIPTS}/pr-verdict.sh" "$SKIP_TESTS" "$has_projects" "$checks" "$FLOWS" "$flows")"
echo "${verdict}: project checks ${checks}, critical flows ${flows}"
bash "${JOBS_DIR}/steps.sh" summary
[[ "$verdict" == "success" ]] || exit 1
cat "${NOTES}"/suite-*.txt 2> /dev/null | bash "${CI_SCRIPTS}/tested-suites.sh" entries > "${NOTES}/suites.txt"
exit 0
