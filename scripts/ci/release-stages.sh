#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

collect_stages() {
  local folder="$1" expected="$2" name file
  for name in $expected; do
    file="${folder}/${name}.json"
    if [[ -s "$file" ]] && jq -e --arg name "$name" '.unit == $name and (.stage | type == "string")' "$file" > /dev/null 2>&1; then
      jq -c . "$file"
    else
      jq -cn --arg name "$name" '{unit: $name, stage: "waiting"}'
    fi
  done | jq -cs .
}

units_in() {
  local stages="$1" wanted="$2"
  jq -r --arg wanted "$wanted" '[.[] | select(.stage | IN($wanted | split(" ")[])) | .unit] | join(" ")' <<< "$stages"
}

wave_units() {
  local units="$1" wave="$2"
  factory --arg units "$units" --argjson wave "$wave" \
    '[.units[] | select(.wave == $wave and (.name | IN($units | split(" ")[]))) | .name] | tojson'
}

case "${1:-}" in
  collect) collect_stages "${2:?folder required}" "${3:-}" ;;
  units) units_in "${2:?stages required}" "${3:?wanted stages required}" ;;
  wave) wave_units "${2:-}" "${3:?wave required}" ;;
  *)
    echo "usage: release-stages.sh collect <folder> <units> | units <stages-json> <wanted> | wave <units> <wave>" >&2
    exit 2 ;;
esac
