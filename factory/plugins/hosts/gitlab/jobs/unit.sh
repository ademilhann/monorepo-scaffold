#!/usr/bin/env bash

set -eo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

NAME="$2"
STAGE="${NOTES}/stages/${NAME}"
mkdir -p "$STAGE"

released() {
  sed -n "s/^$1=//p" "${STAGE}/release.env"
}

go_to_release() {
  fetch_branches
  git checkout --quiet --detach "$(released SHA)"
  FACTORY_JSON=""
  load_factory
}

promote_unit() {
  local copy="${RUNNER_TEMP}/main" version sha
  touch "${STAGE}/started"
  push_with_token
  fetch_branches
  if [[ "${PROMOTE:-true}" == "true" ]]; then
    git checkout --quiet --detach "origin/${MAIN_BRANCH}"
    mkdir -p "$copy"
    cp -R factory factory.yml scripts "$copy"
    version="$(env -u FACTORY_JSON -u FACTORY_ROOT CALLER_DEPLOYS=1 bash "${copy}/scripts/release/promote.sh" "$NAME" "$BUMP" "$MERGE_SHA")"
    sha="$(git rev-parse HEAD)"
  else
    sha="$(git rev-parse "origin/${RELEASE_PREFIX}${NAME}")"
    git checkout --quiet --detach "$sha"
    version="$(env -u FACTORY_JSON node scripts/release/version.mjs current "$NAME")"
  fi
  printf 'SHA=%s\nVERSION=%s\n' "$sha" "$version" | tee "${STAGE}/release.env"
}

test_unit() {
  local project path
  go_to_release
  project="$(unit "$NAME" .project)"
  path="$(unit "$NAME" .path)"
  if [[ "$(bash scripts/ci/tested-suites.sh passed "$project" "${PASSED_SUITES:-}" || echo false)" == "true" ]]; then
    echo "The same code passed every test on the merge request."
    return
  fi
  make -C "$path" install
  make -C "$path" arch-check
  make -C "$path" test
}

wait_for_docker() {
  local attempt
  for ((attempt = 0; attempt < 30; attempt++)); do
    docker info > /dev/null 2>&1 && return 0
    sleep 1
  done
  echo "No Docker answers at ${DOCKER_HOST}. The runner has to allow privileged containers; doc/guide/gitlab.md says how." >&2
  return 1
}

build_unit() {
  local version image variable
  go_to_release
  wait_for_docker
  version="$(released VERSION)"
  variable="BUILD_ENV_$(unit "$NAME" .key)"
  BUILD_ENV="${!variable:-}" bash scripts/deploy/image.sh build "$NAME" "$version"
  image="$(bash scripts/deploy/image.sh name "$NAME" "$version")"
  docker run --rm -v /var/run/docker.sock:/var/run/docker.sock "$TRIVY_IMAGE" image --quiet --exit-code 1 --ignore-unfixed \
    --severity "$(factory .ci.deploy.scan_severity)" --timeout 5m "$image"
  bash scripts/deploy/image.sh login
  bash scripts/deploy/image.sh push "$NAME" "$version"
  bash scripts/deploy/image.sh logout
  echo "$image" > "${STAGE}/image"
}

deploy_unit() {
  go_to_release
  bash "${JOBS_DIR}/deploy-tools.sh"
  touch "${STAGE}/deploying"
  bash scripts/deploy/unit.sh deploy "$NAME" "$(cat "${STAGE}/image")" "$(released VERSION)"
  touch "${STAGE}/live"
}

undo_unit() {
  bash "${JOBS_DIR}/deploy-tools.sh"
  bash scripts/deploy/unit.sh undo "$NAME"
}

main() {
  case "$1" in
    promote) promote_unit ;;
    test) test_unit ;;
    build) build_unit ;;
    deploy) deploy_unit ;;
    undo) undo_unit ;;
    *)
      echo "usage: unit.sh promote | test | build | deploy | undo <unit>" >&2
      return 2 ;;
  esac
  exit 0
}

main "$@"
