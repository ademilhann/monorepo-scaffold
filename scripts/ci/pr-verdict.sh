#!/usr/bin/env bash

set -uo pipefail

is_green_or_excused() {
  local result="$1" excused="$2"
  [[ "$result" == "success" || ("$result" == "skipped" && "$excused" == "true") ]]
}

pr_verdict() {
  local skip_tests="$1" has_projects="$2" check_result="$3" flows_needed="$4" flows_result="$5"
  local check_excused="false" flows_excused="false"
  [[ "$skip_tests" == "true" || "$has_projects" == "false" ]] && check_excused="true"
  [[ "$flows_needed" == "false" ]] && flows_excused="true"
  if is_green_or_excused "$check_result" "$check_excused" && is_green_or_excused "$flows_result" "$flows_excused"; then
    echo "success"
  else
    echo "failure"
  fi
}

pr_verdict "${1-}" "${2-}" "${3-}" "${4-}" "${5-}"
