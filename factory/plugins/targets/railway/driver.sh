#!/usr/bin/env bash

RAILWAY_API="${RAILWAY_API:-https://backboard.railway.com/graphql/v2}"

railway_request() {
  local query="$1" variables="$2" answer
  answer="$(jq -n --arg query "$query" --argjson variables "$variables" '{query: $query, variables: $variables}' \
    | curl --fail-with-body --silent --show-error --max-time 30 "$RAILWAY_API" \
      -H "Content-Type: application/json" -H @<(printf 'Project-Access-Token: %s\n' "${RAILWAY_TOKEN:-}") --data-binary @-)" || {
    echo "::error::Railway did not accept the request" >&2
    return 1
  }
  if jq -e '.errors | length > 0' <<< "$answer" > /dev/null; then
    jq -r '"::error::Railway: \(.errors[0].message)"' <<< "$answer" >&2
    return 1
  fi
  jq -c .data <<< "$answer"
}

railway_ids() {
  jq -cn --arg service "$(unit "$1" .service_id)" --arg environment "$(target_setting "$1" environment_id)" \
    '{service: $service, environment: $environment}'
}

railway_deploy_image() {
  local name="$1" image="$2" ids deployment
  ids="$(railway_ids "$name")"
  railway_request 'mutation($service: String!, $environment: String!, $input: ServiceInstanceUpdateInput!) {
      serviceInstanceUpdate(serviceId: $service, environmentId: $environment, input: $input) }' \
    "$(jq -c --arg image "$image" '. + {input: {source: {image: $image}}}' <<< "$ids")" > /dev/null || return 1
  deployment="$(railway_request 'mutation($service: String!, $environment: String!) {
      serviceInstanceDeployV2(serviceId: $service, environmentId: $environment) }' "$ids" \
    | jq -er .serviceInstanceDeployV2)" || return 1
  railway_wait "$deployment"
}

railway_wait() {
  local deployment="$1" status deadline=$((SECONDS + ROLLOUT_TIMEOUT))
  while ((SECONDS < deadline)); do
    status="$(railway_request 'query($id: String!) { deployment(id: $id) { status } }' \
      "$(jq -cn --arg id "$deployment" '{id: $id}')" | jq -r .deployment.status)" || return 1
    case "$status" in
      SUCCESS | SLEEPING) return 0 ;;
      FAILED | CRASHED | REMOVED | SKIPPED)
        echo "::error::Railway deployment ${deployment} ended as ${status}" >&2
        return 1 ;;
    esac
    sleep "$POLL_SECONDS"
  done
  echo "::error::Railway deployment ${deployment} was not ready in ${ROLLOUT_TIMEOUT}s" >&2
  return 1
}

railway_apply() {
  railway_deploy_image "$1" "$2"
}

railway_snapshot() {
  local answer
  answer="$(railway_request 'query($service: String!, $environment: String!) {
      serviceInstance(serviceId: $service, environmentId: $environment) { source { image } } }' \
    "$(railway_ids "$1")")" || return 1
  jq -r --arg none "$NOT_DEPLOYED" '.serviceInstance.source.image // $none' <<< "$answer"
}

railway_restore() {
  railway_deploy_image "$1" "$2"
}

railway_undo() {
  local previous
  previous="$(railway_request 'query($input: DeploymentListInput!) {
      deployments(first: 20, input: $input) { edges { node { status meta } } } }' \
    "$(railway_ids "$1" | jq -c '{input: {serviceId: .service, environmentId: .environment}}')" \
    | jq -r '[.deployments.edges[].node.meta.image // empty] as $images
        | [$images[] | select(. != $images[0])][0] // empty')" || return 1
  if [[ -z "$previous" ]]; then
    echo "::error::$1 has no earlier image on Railway" >&2
    return 1
  fi
  railway_deploy_image "$1" "$previous"
}
