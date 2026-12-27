#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/driver.sh"

check_smoke() {
  local name="$1" url
  url="$(unit "$name" .url)"
  if [[ -z "$url" ]]; then
    echo "::notice::${name} has no url in factory.yml, so its public address was not checked"
    return 0
  fi
  bash "${SCRIPT_DIR}/../ci/smoke-check.sh" "${url}$(unit "$name" .health.path)" "$(unit "$name" .health.expect)"
}

deploy_unit() {
  local name="$1" image="$2" version="$3" before
  before="$(driver_snapshot "$name")" || return 1
  driver_apply "$name" "$image" "$version" || return 1
  check_smoke "$name" && return 0
  take_back "$name" "$before"
  return 1
}

main() {
  case "${1:-}" in
    deploy) deploy_unit "${2:?unit required}" "${3:?image required}" "${4:?version required}" ;;
    undo) driver_undo "${2:?unit required}" ;;
    *)
      echo "usage: unit.sh deploy <unit> <image> <version> | undo <unit>" >&2
      return 2 ;;
  esac
}

main "$@"
