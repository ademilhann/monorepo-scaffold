#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"

FIRST_WAVE=1

as_json() {
  jq -cn --arg words "$1" '$words | split(" ") | map(select(. != ""))'
}

redeployed_backends() {
  local touched="$1" pending="$2"
  factory --arg touched "$touched" --arg pending "$pending" --argjson wave "$FIRST_WAVE" '
    [.units[] | select(.wave == $wave and (.name | IN($touched | split(" ")[]) and (IN($pending | split(" ")[]) | not)))
      | .name] | join(" ")'
}

plan_release() {
  local touched pending shipped watched
  touched="$(bash "${SCRIPT_DIR}/release-gate.sh" units)" || return 1
  pending="$touched"
  if [[ "${MODE:-}" == "merged" ]]; then
    pending="$(bash "${SCRIPT_DIR}/release-gate.sh" unreleased "$MERGE_SHA" <<< "$touched")" || return 1
    if [[ -z "$pending" ]]; then
      echo "ready=false"
      return 0
    fi
  fi
  shipped="$(xargs <<< "$(redeployed_backends "$touched" "$pending") ${pending}")"
  watched="$(factory --arg units "$shipped" 'any(.units[]; .name | IN($units | split(" ")[]))')"
  echo "ready=true"
  echo "units=${shipped}"
  echo "pending=$(as_json "$pending")"
  echo "watched=${watched}"
  for wave in 1 2 3; do
    echo "wave${wave}=$(bash "${SCRIPT_DIR}/release-stages.sh" wave "$shipped" "$wave")"
  done
}

irreversible_units() {
  local units="$1" findings
  findings="$(cat)"
  factory --arg units "$units" --arg findings "$findings" '
    ($findings | split("\n") | map(select(. != ""))) as $paths
    | [.units[] | select(.name | IN($units | split(" ")[]))
        | .path as $path | select(any($paths[]; startswith($path + "/"))) | .name] | join(" ")'
}

case "${1:-}" in
  plan) plan_release ;;
  irreversible) irreversible_units "${2:-}" ;;
  *)
    echo "usage: release-plan.sh plan < changed-paths | irreversible <units> < findings" >&2
    exit 2 ;;
esac
