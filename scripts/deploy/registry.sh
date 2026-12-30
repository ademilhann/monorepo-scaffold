#!/usr/bin/env bash

REGISTRY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${REGISTRY_DIR}/../lib/config.sh"
for registry in "${REGISTRY_DIR}/../../factory/plugins/registries"/*/registry.sh; do
  # shellcheck source=/dev/null
  [ ! -f "$registry" ] || . "$registry"
done

registry_host() {
  local prefix
  prefix="$(factory '.units[0].image // ""')"
  echo "${prefix%%/*}"
}

registry_user() {
  "$(factory .registry.provider)_user" "$1"
}

registry_password() {
  "$(factory .registry.provider)_password" "$1"
}
