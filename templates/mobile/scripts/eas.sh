#!/usr/bin/env bash
# eas.sh <build|submit|store|update|promote|revert|rollback>
# Every call to EAS the mobile workflow makes. Reads CHANNEL, PLATFORM, ROLLOUT, UPDATE_GROUPS, BUILD_ID
# and RUNTIME_VERSION from the environment and writes its results to GITHUB_OUTPUT.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

operation="${1:?usage: eas.sh <build|submit|store|update|promote|revert|rollback>}"
channel="${CHANNEL:-preview}"
platform="${PLATFORM:-android}"
rollout="${ROLLOUT:-100}"
commit="$(git rev-parse --short HEAD)"

eas() { npx --yes eas-cli "$@"; }

fail() {
  echo "::error::$*"
  exit 1
}

output() { echo "$1=$2" | tee -a "${GITHUB_OUTPUT:-/dev/null}"; }

summary() { echo "$*" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"; }

build() {
  local result id status
  result="$(eas build --profile "$channel" --platform "$platform" --non-interactive --json)"
  id="$(jq -r '.[0].id // ""' <<< "$result")"
  status="$(jq -r '.[0].status // ""' <<< "$result")"
  [[ "$status" == FINISHED && -n "$id" ]] || fail "the build did not finish (status '$status', id '$id')"
  output build_id "$id"
  summary "Build \`$id\` ($channel, $platform) is ready. To submit it, run this workflow with **submit** and that id."
}

submit() {
  [[ -n "${BUILD_ID:-}" ]] || fail "submit needs BUILD_ID, the id a build run printed"
  eas submit --profile production --platform "$platform" --id "$BUILD_ID" --non-interactive
}

store() {
  eas build --profile production --platform all --non-interactive --no-wait --auto-submit
  summary "Store builds for iOS and Android are queued. EAS submits them when they finish."
}

update() {
  local flags=(--force-end-active-rollout) result groups
  bash scripts/ota-precheck.sh "$channel"
  bash scripts/ota-verify-bundle.sh "$channel" ios
  bash scripts/ota-verify-bundle.sh "$channel" android
  [[ "$rollout" == 100 ]] || flags+=(--rollout-percentage "$rollout")
  result="$(eas update --branch "$channel" --environment "$channel" "${flags[@]}" \
    --message "Update $commit" --non-interactive --json)"
  groups="$(jq -r '[.[].group] | unique | join(" ")' <<< "$result")"
  [[ -n "$groups" ]] || fail "eas update printed no update group"
  output group "$groups"
  summary "Update \`$groups\` ($channel, $commit) is out to ${rollout}% of the devices."
}

for_each_group() {
  local group status=0
  [[ -n "${UPDATE_GROUPS:-}" ]] || fail "$operation needs UPDATE_GROUPS"
  for group in $UPDATE_GROUPS; do "$1" "$group" || status=1; done
  return "$status"
}

open_to_everyone() { eas update:edit "$1" --rollout-percentage 100 --non-interactive; }

take_back() { eas update:revert-update-rollout --group "$1" --message "Take back a failed release" --non-interactive; }

rollback() {
  [[ "${RUNTIME_VERSION:-}" =~ ^[0-9a-f]{40}$ ]] ||
    fail "rollback needs RUNTIME_VERSION, the 40 character hash that make ota-precheck prints"
  eas update:roll-back-to-embedded --branch "$channel" --platform "$platform" \
    --runtime-version "$RUNTIME_VERSION" --message "Roll back, $commit" --non-interactive
}

case "$operation" in
  build | submit | store | update | rollback) "$operation" ;;
  promote) for_each_group open_to_everyone ;;
  revert) for_each_group take_back ;;
  *) fail "unknown operation '$operation'" ;;
esac
