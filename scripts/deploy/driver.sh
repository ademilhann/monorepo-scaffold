#!/usr/bin/env bash

DRIVER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${DRIVER_DIR}/../lib/config.sh"
. "${DRIVER_DIR}/providers/kubernetes.sh"
. "${DRIVER_DIR}/providers/railway.sh"
. "${DRIVER_DIR}/providers/coolify.sh"

NOT_DEPLOYED="none"
ROLLOUT_TIMEOUT="$(factory '.ci.deploy.rollout_timeout_seconds // 300')"
POLL_SECONDS="$(factory '.ci.deploy.poll_seconds // 5')"

provider_of() {
  unit "$1" .provider
}

is_served() {
  case "$(provider_of "$1")" in
    kubernetes | railway | coolify) return 0 ;;
  esac
  return 1
}

target_setting() {
  local target
  target="$(unit "$1" .target)" || return 1
  jq -r --arg target "$target" --arg key "$2" '.targets[$target][$key] // ""' <<< "$FACTORY_JSON"
}

image_of() {
  echo "${1##* }"
}

driver_snapshot() {
  "$(provider_of "$1")_snapshot" "$1"
}

driver_restore() {
  "$(provider_of "$1")_restore" "$1" "$2"
}

driver_apply() {
  local name="$1" image="$2" version="$3" before
  before="$(driver_snapshot "$name")" || return 1
  if "$(provider_of "$name")_apply" "$name" "$image" "$version"; then
    return 0
  fi
  echo "::error::${name} did not become ready" >&2
  take_back "$name" "$before"
  return 1
}

take_back() {
  local name="$1" before="$2"
  if [[ "$before" == "$NOT_DEPLOYED" ]]; then
    echo "::error::${name} has no earlier version to go back to" >&2
    return 1
  fi
  echo "going back to $(image_of "$before")" >&2
  driver_restore "$name" "$before"
}

driver_undo() {
  "$(provider_of "$1")_undo" "$1"
}
