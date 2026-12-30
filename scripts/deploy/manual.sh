#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"

TRIVY_IMAGE="${TRIVY_IMAGE:-aquasec/trivy:0.75.0}"
MAIN_BRANCH="$(factory .repository.default_branch)"

die() {
  echo "error: $*" >&2
  exit 1
}

confirm() {
  local reply=""
  [[ "${YES:-}" == "1" ]] && return 0
  [[ -t 0 ]] || die "no terminal to confirm on; run again with YES=1"
  printf '%s [y/N] ' "$1"
  read -r reply || true
  [[ "$reply" =~ ^[yY] ]]
}

require_clean_tree() {
  [[ -z "$(git status --porcelain)" ]] || die "commit or stash your changes first"
}

scan_image() {
  local folder
  folder="$(mktemp -d)"
  docker save -o "${folder}/image.tar" "$1"
  docker run --rm -v "${folder}:/scan:ro" -v trivy-cache:/root/.cache/trivy "$TRIVY_IMAGE" image \
    --input /scan/image.tar --severity "$(factory .ci.deploy.scan_severity)" --exit-code 1 --timeout 10m
  rm -rf "$folder"
}

release_served() {
  local name="$1" version="$2" branch="$3" image build_env
  build_env="BUILD_ENV_$(unit "$name" .key)"
  export BUILD_ENV="${!build_env:-}"
  bash "${SCRIPT_DIR}/image.sh" login
  bash "${SCRIPT_DIR}/image.sh" build "$name" "$version"
  image="$(bash "${SCRIPT_DIR}/image.sh" name "$name" "$version")"
  scan_image "$image"
  confirm "Release ${name} ${version} to production?" || die "nothing was pushed; the release commit is on the local branch ${branch}"
  git push origin "$branch"
  bash "${SCRIPT_DIR}/image.sh" push "$name" "$version"
  bash "${SCRIPT_DIR}/unit.sh" deploy "$name" "$image" "$version"
}

release_mobile() {
  local name="$1" version="$2" branch="$3" level="$4" operation="store"
  [[ "$level" == "ota" ]] && operation="update"
  confirm "Publish ${name} ${version} (${operation}) to production?" || die "nothing was pushed; the release commit is on the local branch ${branch}"
  git push origin "$branch"
  (cd "$(unit "$name" .path)" && CHANNEL=production ROLLOUT=100 bash scripts/eas.sh "$operation")
}

main() {
  local name="${1:-}" level="${2:-patch}" version branch
  unit "$name" .name > /dev/null 2>&1 || die "UNIT must be one of: $(factory '[.units[].name] | join(", ")')"
  original="$(git rev-parse --abbrev-ref HEAD)"
  branch="$(factory .ci.branches.release_prefix)${name}"
  require_clean_tree
  trap 'git checkout --quiet "$original"' EXIT

  echo "Releasing ${name} from origin/${MAIN_BRANCH}"
  version="$(CALLER_DEPLOYS=1 NO_PUSH=1 bash "${SCRIPT_DIR}/../release/promote.sh" "$name" "$level")"
  make -C "$(unit "$name" .path)" before-commit
  if [[ "$(unit "$name" .served)" == "true" ]]; then
    release_served "$name" "$version" "$branch"
  elif [[ "$(unit "$name" .provider)" == "eas" ]]; then
    release_mobile "$name" "$version" "$branch" "$level"
  else
    die "${name} has no deploy target in factory.yml"
  fi
  echo "${name} ${version} is live"
}

main "$@"
