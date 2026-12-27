#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

HIGH_LABEL="$(factory .ci.labels.risk_high)"
LOW_LABEL="$(factory .ci.labels.risk_low)"
read_list CRITICAL_PATHS '.ci.risk.critical[], (.projects[] | .path as $path | (.critical // [])[] | "\($path)/\(.)")'
read_list GATE_PATHS ".ci.risk.gates[]"
read_list TEST_PATHS ".ci.risk.tests[]"

is_critical_path() {
  local path="$1"
  matches_any "$path" "${GATE_PATHS[@]}" && return 0
  matches_any "$path" "${TEST_PATHS[@]}" && return 1
  matches_any "$path" "${CRITICAL_PATHS[@]}"
}

risk_level() {
  local path level="low"
  while IFS= read -r path || [[ -n "$path" ]]; do
    [[ -n "$path" ]] || continue
    if is_critical_path "$path"; then
      level="high"
    fi
  done
  echo "$level"
}

risk_label() {
  if [[ "$(risk_level)" == "high" ]]; then
    echo "$HIGH_LABEL"
  else
    echo "$LOW_LABEL"
  fi
}

critical_paths() {
  local path
  while IFS= read -r path || [[ -n "$path" ]]; do
    [[ -n "$path" ]] || continue
    if is_critical_path "$path"; then
      printf '%s\n' "$path"
    fi
  done
}

main() {
  local command="${1:-}"
  case "$command" in
    level) risk_level ;;
    label) risk_label ;;
    critical) critical_paths ;;
    *)
      echo "usage: risk-paths.sh level|label|critical < changed-paths" >&2
      return 2 ;;
  esac
}

[ -n "${RISK_PATHS_NO_MAIN:-}" ] || main "$@"
