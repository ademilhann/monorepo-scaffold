#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"
. "${SCRIPT_DIR}/../deploy/driver.sh"

served_units() {
  factory '.units[] | select(.provider | IN("kubernetes", "railway", "coolify")) | .name'
}

snapshot_units() {
  local name version
  for name in ${1:-$(served_units)}; do
    is_served "$name" || continue
    version="$(driver_snapshot "$name")" || return 1
    if [[ -z "$version" || "$version" == *$'\n'* || "$version" == *";"* ]]; then
      echo "::error::the live version of ${name} could not be read: [${version}]" >&2
      return 1
    fi
    echo "${name} ${version}"
  done
}

noted_version() {
  sed -n "s/^$1 //p" | head -1
}

restore_unit() {
  local name="$1" noted live
  noted="$(noted_version "$name")"
  if [[ -z "$noted" ]]; then
    echo "::error::${name} is not in the noted versions" >&2
    return 1
  fi
  if [[ "$noted" == "$NOT_DEPLOYED" ]]; then
    echo "first"
    return 0
  fi
  live="$(driver_snapshot "$name")" || return 1
  if [[ "$(image_of "$live")" == "$(image_of "$noted")" ]]; then
    echo "unchanged"
    return 0
  fi
  driver_restore "$name" "$noted" >&2 || return 1
  echo "restored"
}

live_version() {
  local name="$1" noted live
  noted="$(noted_version "$name")"
  live="$(driver_snapshot "$name")" || return 1
  if [[ "$(image_of "$live")" == "$(image_of "$noted")" ]]; then
    echo "previous"
  else
    echo "new"
  fi
}

main() {
  case "${1:-}" in
    snapshot) snapshot_units "${2:-}" ;;
    restore) restore_unit "${2:?unit required}" ;;
    live) live_version "${2:?unit required}" ;;
    *)
      echo "usage: release-rollback.sh snapshot [<units>] | restore <unit> | live <unit> < noted-versions" >&2
      return 2
      ;;
  esac
}

[ -n "${RELEASE_ROLLBACK_NO_MAIN:-}" ] || main "$@"
