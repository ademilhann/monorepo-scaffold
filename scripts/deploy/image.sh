#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/registry.sh"

registry_login() {
  registry_password push | tr -d '\n' | docker login "$(registry_host)" -u "$(registry_user push)" --password-stdin
}

build_arguments() {
  unit "$1" '.build_args | to_entries[] | "\(.key)=\(.value)"'
  echo "VERSION=$2"
  printf '%s\n' "${BUILD_ENV:-}"
}

build_image() {
  local name="$1" version="$2" argument
  local -a arguments=()
  while IFS= read -r argument; do
    [[ -n "$argument" ]] && arguments+=(--build-arg "$argument")
  done < <(build_arguments "$name" "$version" || true)
  docker build --platform "$(factory .ci.deploy.image_platform)" --provenance=false \
    "${arguments[@]}" -t "$(image_name "$name" "$version")" "${FACTORY_ROOT}/$(unit "$name" .path)"
}

image_name() {
  echo "$(unit "$1" .image):$2"
}

case "${1:-}" in
  login) registry_login ;;
  logout) docker logout "$(registry_host)" ;;
  name) image_name "${2:?unit required}" "${3:?version required}" ;;
  build) build_image "${2:?unit required}" "${3:?version required}" ;;
  push) docker push "$(image_name "${2:?unit required}" "${3:?version required}")" ;;
  *)
    echo "usage: image.sh login | logout | name|build|push <unit> <version>" >&2
    exit 2 ;;
esac
