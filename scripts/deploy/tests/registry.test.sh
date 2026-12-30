#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${tests_dir}/../../ci/tests/assert.sh"
set +e

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
cat > "${work_dir}/docker" <<'DOCKER'
#!/usr/bin/env bash
echo "$* <<< $(cat)"
DOCKER
chmod +x "${work_dir}/docker"

login_with() {
  local provider="$1"
  shift
  sed "s|^registry:.*|registry: ${provider}|" "${tests_dir}/../../../factory/tests/fixture.yml" > "${work_dir}/factory.yml"
  env -u GITHUB_TOKEN -u GITHUB_ACTOR -u REGISTRY_USERNAME -u REGISTRY_PASSWORD FACTORY_FILE="${work_dir}/factory.yml" \
    PATH="${work_dir}:${PATH}" "$@" bash "${tests_dir}/../image.sh" login
}

assert_eq "ghcr takes the token of the job" "login ghcr.io -u octo --password-stdin <<< job" \
  "$(login_with '{ provider: ghcr }' GITHUB_TOKEN=job GITHUB_ACTOR=octo)"
assert_eq "ghcr prefers the account of this machine" "login ghcr.io -u me --password-stdin <<< own" \
  "$(login_with '{ provider: ghcr }' GITHUB_TOKEN=job GITHUB_ACTOR=octo REGISTRY_USERNAME=me REGISTRY_PASSWORD=own)"
assert_eq "DigitalOcean takes its token for both" "login registry.digitalocean.com -u do-1 --password-stdin <<< do-1" \
  "$(login_with '{ provider: digitalocean, image_prefix: registry.digitalocean.com/octo }' DIGITALOCEAN_ACCESS_TOKEN=do-1)"
assert_eq "another registry takes the account it was given" "login images.example -u me --password-stdin <<< own" \
  "$(login_with '{ provider: custom, image_prefix: images.example/octo }' REGISTRY_USERNAME=me REGISTRY_PASSWORD=own)"

FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
export FACTORY_FILE
. "${tests_dir}/../registry.sh"
set +e
assert_eq "the token of a job is not kept in a cluster" "" "$(unset REGISTRY_PASSWORD; GITHUB_TOKEN=job registry_password pull)"

finish
