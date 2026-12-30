#!/usr/bin/env bash

gitlab_user() {
  local fallback=""
  [[ "$1" == "push" ]] && fallback="${CI_REGISTRY_USER:-}"
  echo "${REGISTRY_USERNAME:-$fallback}"
}

gitlab_password() {
  local fallback=""
  [[ "$1" == "push" ]] && fallback="${CI_REGISTRY_PASSWORD:-}"
  echo "${REGISTRY_PASSWORD:-$fallback}"
}
