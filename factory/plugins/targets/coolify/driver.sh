#!/usr/bin/env bash

coolify_request() {
  local method="$1" unit_name="$2" path="$3" body="${4:-}" url
  url="$(target_setting "$unit_name" url)"
  curl --fail-with-body --silent --show-error --max-time 30 -X "$method" "${url%/}/api/v1${path}" \
    -H "Content-Type: application/json" -H @<(printf 'Authorization: Bearer %s\n' "${COOLIFY_TOKEN:-}") \
    ${body:+--data-binary "$body"}
}

coolify_deploy_image() {
  local name="$1" image="$2" id deployment
  id="$(unit "$name" .service_id)" || return 1
  coolify_request PATCH "$name" "/applications/${id}" \
    "$(jq -cn --arg name "${image%:*}" --arg tag "${image##*:}" \
      '{docker_registry_image_name: $name, docker_registry_image_tag: $tag}')" > /dev/null || return 1
  deployment="$(coolify_request POST "$name" "/deploy?uuid=${id}" | jq -er '.deployments[0].deployment_uuid')" || return 1
  coolify_wait "$name" "$deployment"
}

coolify_wait() {
  local name="$1" deployment="$2" status deadline=$((SECONDS + ROLLOUT_TIMEOUT))
  while ((SECONDS < deadline)); do
    status="$(coolify_request GET "$name" "/deployments/${deployment}" | jq -r .status)" || return 1
    case "$status" in
      finished | success) return 0 ;;
      failed | error | cancelled*)
        echo "::error::Coolify deployment ${deployment} ended as ${status}" >&2
        return 1 ;;
    esac
    sleep "$POLL_SECONDS"
  done
  echo "::error::Coolify deployment ${deployment} was not ready in ${ROLLOUT_TIMEOUT}s" >&2
  return 1
}

coolify_apply() {
  coolify_deploy_image "$1" "$2"
}

coolify_snapshot() {
  local answer
  answer="$(coolify_request GET "$1" "/applications/$(unit "$1" .service_id)")" || return 1
  jq -r --arg none "$NOT_DEPLOYED" '
    if (.docker_registry_image_name // "") == "" then $none
    else "\(.docker_registry_image_name):\(.docker_registry_image_tag // "latest")" end' <<< "$answer"
}

coolify_restore() {
  coolify_deploy_image "$1" "$2"
}

coolify_undo() {
  local name="$1" id previous live
  id="$(unit "$name" .service_id)" || return 1
  live="$(coolify_snapshot "$name")" || return 1
  previous="$(coolify_request GET "$name" "/deployments/applications/${id}?take=20" \
    | jq -r --arg live "${live##*:}" '
        [(.deployments // .)[] | select(.status == "finished") | .docker_registry_image_tag // empty | select(. != $live)][0] // empty')" \
    || return 1
  if [[ -z "$previous" ]]; then
    echo "::error::${name} has no earlier image on Coolify" >&2
    return 1
  fi
  coolify_deploy_image "$name" "${live%:*}:${previous}"
}
