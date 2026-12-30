#!/usr/bin/env bash

ghcr_user() {
  local fallback=""
  [[ "$1" == "push" ]] && fallback="${GITHUB_ACTOR:-}"
  echo "${REGISTRY_USERNAME:-$fallback}"
}

ghcr_password() {
  local fallback=""
  [[ "$1" == "push" ]] && fallback="${GITHUB_TOKEN:-}"
  echo "${REGISTRY_PASSWORD:-$fallback}"
}
