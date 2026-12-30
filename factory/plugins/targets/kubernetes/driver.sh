#!/usr/bin/env bash

IMAGE_PATH='{.spec.template.spec.containers[0].image}'
REVISION_PATH='{.metadata.annotations.deployment\.kubernetes\.io/revision}'

namespace_of() {
  local namespace
  namespace="$(target_setting "$1" namespace)"
  echo "${namespace:-default}"
}

wait_for_rollout() {
  kubectl rollout status "deployment/$1" -n "$2" --timeout="${ROLLOUT_TIMEOUT}s" >&2
}

rendered_manifest() {
  local file="$1" image="$2" version="$3"
  sed -E \
    -e "s|image: ${image%:*}:.*|image: ${image}|" \
    -e "s|(app.kubernetes.io/version): .*|\1: \"${version}\"|" \
    "$file"
}

kubernetes_apply() {
  local name="$1" image="$2" version="$3" folder namespace file
  folder="${FACTORY_ROOT}/$(unit "$name" .manifests)"
  namespace="$(namespace_of "$name")"
  if ! compgen -G "${folder}/*.yml" > /dev/null; then
    echo "::error::${folder} holds no manifest; run make factory-sync" >&2
    return 1
  fi
  for file in "$folder"/*.yml; do
    rendered_manifest "$file" "$image" "$version" | kubectl apply -n "$namespace" -f - >&2 || return 1
  done
  wait_for_rollout "$name" "$namespace"
}

kubernetes_snapshot() {
  local name="$1" namespace found version
  namespace="$(namespace_of "$name")"
  found="$(kubectl get deployment "$name" -n "$namespace" --ignore-not-found -o name)" || return 1
  if [[ -z "$found" ]]; then
    echo "$NOT_DEPLOYED"
    return 0
  fi
  version="$(kubectl get deployment "$name" -n "$namespace" -o jsonpath="${REVISION_PATH} ${IMAGE_PATH}")" || return 1
  [[ "$version" =~ ^[0-9]+\ [^\ ]+$ ]] || return 1
  echo "$version"
}

kubernetes_restore() {
  local name="$1" revision="${2%% *}" namespace
  namespace="$(namespace_of "$name")"
  if ! kubectl rollout undo "deployment/${name}" -n "$namespace" --to-revision="$revision" >&2; then
    echo "::error::${name} could not go back to revision ${revision}" >&2
    return 1
  fi
  wait_for_rollout "$name" "$namespace"
}

kubernetes_undo() {
  local name="$1" namespace
  namespace="$(namespace_of "$name")"
  kubectl rollout undo "deployment/${name}" -n "$namespace" >&2 && wait_for_rollout "$name" "$namespace"
}
