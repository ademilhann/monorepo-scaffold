#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

FLOW_PROJECT="$(factory '.ci.flows.project // ""')"
FULL_TESTS_ON="$(factory .ci.pull_requests.full_tests_on)"
read_list FLOW_PATHS ".ci.flows.paths[]"
read_list NO_BEHAVIOUR_PATHS ".ci.flows.no_behaviour[]"

touches_a_flow() {
  local path touched=1
  while IFS= read -r path || [[ -n "$path" ]]; do
    matches_any "$path" "${NO_BEHAVIOUR_PATHS[@]+"${NO_BEHAVIOUR_PATHS[@]}"}" && continue
    matches_any "$path" "${FLOW_PATHS[@]+"${FLOW_PATHS[@]}"}" && touched=0
  done
  return "$touched"
}

flows_needed() {
  local risk="$1" skip_tests="$2" skip_e2e="$3"
  if touches_a_flow && [[ -n "$FLOW_PROJECT" && "$risk" == "$FULL_TESTS_ON" \
    && "$skip_tests" != "true" && "$skip_e2e" != "true" ]]; then
    echo "true"
  else
    echo "false"
  fi
}

if [[ "${1:-}" == "needed" && $# -eq 4 ]]; then
  flows_needed "$2" "$3" "$4"
else
  echo "usage: flow-paths.sh needed <risk> <skip-tests> <skip-e2e> < changed-paths" >&2
  exit 2
fi
