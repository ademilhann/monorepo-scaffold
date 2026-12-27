#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/../../ci/tests/assert.sh"
. "${tests_dir}/../driver.sh"
set +e
POLL_SECONDS=0
ROLLOUT_TIMEOUT=5

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
calls="${work_dir}/calls"
: > "$calls"

echo "kubernetes"
kubectl() {
  local input=""
  [[ "$1" == "apply" ]] && input="$(cat)"
  echo "$*${input:+ <<< $(tr '\n' ' ' <<< "$input")}" >> "$calls"
  case "$1 $2" in
    "get deployment")
      if [[ "$*" == *"-o name"* ]]; then
        [[ -n "${deployed:-}" ]] && echo "deployment.apps/$3"
      else
        echo "7 ghcr.io/octo/ms/$3:2.0.0"
      fi
      return 0 ;;
    "rollout status") return "${rollout_code:-0}" ;;
  esac
}

deployed=1
assert_eq "a snapshot holds the revision and the image" "7 ghcr.io/octo/ms/ms-api:2.0.0" "$(driver_snapshot ms-api)"
deployed=""
assert_eq "a unit that was never deployed is no error" "none" "$(driver_snapshot ms-api)"

FACTORY_ROOT="$work_dir"
driver_apply ms-api ghcr.io/octo/ms/ms-api:2.1.0 2.1.0 2> /dev/null
assert_eq "a unit without manifests is refused" "1" "$?"

mkdir -p "${work_dir}/k8s/ms/ms-api"
printf 'image: ghcr.io/octo/ms/ms-api:dev\napp.kubernetes.io/version: "dev"\n' > "${work_dir}/k8s/ms/ms-api/deployment.yml"
: > "$calls"
driver_apply ms-api ghcr.io/octo/ms/ms-api:2.1.0 2.1.0 2> /dev/null
assert_eq "a healthy rollout passes" "0" "$?"
assert_has "the manifest gets the new image and version" \
  'image: ghcr.io/octo/ms/ms-api:2.1.0 app.kubernetes.io/version: "2.1.0"' "$(cat "$calls")"

deployed=1
rollout_code=1
: > "$calls"
driver_apply ms-api ghcr.io/octo/ms/ms-api:2.1.0 2.1.0 2> /dev/null
assert_eq "a rollout that never becomes ready fails" "1" "$?"
assert_has "and goes back to the noted revision" "rollout undo deployment/ms-api -n default --to-revision=7" "$(cat "$calls")"

echo "railway"
curl() {
  local body answer argument
  body="$(cat)"
  for argument in "$@"; do
    [[ "$argument" != @/* ]] || cat "${argument#@}" >> "$calls"
  done
  echo "$body" >> "$calls"
  case "$body" in
    *serviceInstanceDeployV2*) answer='{"serviceInstanceDeployV2":"dep-1"}' ;;
    *serviceInstanceUpdate*) answer='{"serviceInstanceUpdate":true}' ;;
    *"deployments("*) answer='{"deployments":{"edges":[{"node":{"meta":{"image":"r/ms-worker:2"}}},{"node":{"meta":{"image":"r/ms-worker:1"}}}]}}' ;;
    *"deployment("*) answer="{\"deployment\":{\"status\":\"${railway_status:-SUCCESS}\"}}" ;;
    *) answer='{"serviceInstance":{"source":{"image":"r/ms-worker:2"}}}' ;;
  esac
  echo "{\"data\":${answer}}"
}

: > "$calls"
assert_eq "a snapshot holds the image" "r/ms-worker:2" "$(driver_snapshot ms-worker)"
driver_apply ms-worker r/ms-worker:3 3 2> /dev/null
assert_eq "a deployment that succeeds passes" "0" "$?"
assert_has "the service gets the new image" '"image": "r/ms-worker:3"' "$(cat "$calls")"
assert_has "with the header of a project token" "Project-Access-Token: " "$(cat "$calls")"
assert_has "in the configured environment" '"environment": "env-1"' "$(cat "$calls")"
railway_status=CRASHED
: > "$calls"
driver_apply ms-worker r/ms-worker:3 3 2> /dev/null
assert_eq "a crashed deployment fails" "1" "$?"
assert_has "and the old image is put back" '"image": "r/ms-worker:2"' "$(cat "$calls")"
railway_status=SUCCESS
: > "$calls"
driver_undo ms-worker 2> /dev/null
assert_has "undo takes the image before the live one" '"image": "r/ms-worker:1"' "$(cat "$calls")"
curl() { cat > /dev/null; echo '{"errors":[{"message":"Not Authorized"}]}'; }
assert_has "a refusal is shown" "Not Authorized" "$(driver_snapshot ms-worker 2>&1)"

echo "coolify"
curl() {
  echo "$*" >> "$calls"
  case "$*" in
    *PATCH*) echo '{"uuid":"app-1"}' ;;
    *"/deploy?uuid"*) echo '{"deployments":[{"deployment_uuid":"dep-9"}]}' ;;
    *"/deployments/applications/"*) echo '{"deployments":[{"status":"finished","docker_registry_image_tag":"2"},{"status":"failed","docker_registry_image_tag":"1.5"},{"status":"finished","docker_registry_image_tag":"1"}]}' ;;
    *"/deployments/dep-9"*) echo "{\"status\":\"${coolify_status:-finished}\"}" ;;
    *) echo '{"docker_registry_image_name":"r/ms-hooks","docker_registry_image_tag":"2"}' ;;
  esac
}
: > "$calls"
assert_eq "a snapshot holds the image" "r/ms-hooks:2" "$(driver_snapshot ms-hooks)"
driver_apply ms-hooks r/ms-hooks:3 3 2> /dev/null
assert_eq "a deployment that finishes passes" "0" "$?"
assert_has "the application gets the new tag" '"docker_registry_image_tag":"3"' "$(cat "$calls")"
coolify_status=failed
: > "$calls"
driver_apply ms-hooks r/ms-hooks:3 3 2> /dev/null
assert_eq "a failed deployment fails" "1" "$?"
assert_has "and the old tag is put back" '"docker_registry_image_tag":"2"' "$(cat "$calls")"
coolify_status=finished
: > "$calls"
driver_undo ms-hooks 2> /dev/null
assert_has "undo skips failed deployments" '"docker_registry_image_tag":"1"' "$(cat "$calls")"
assert_lacks "the token is never an argument" "Bearer" "$(cat "$calls")"

finish
