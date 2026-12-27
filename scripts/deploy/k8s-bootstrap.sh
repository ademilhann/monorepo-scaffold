#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"

PULL_SECRET="registry"

registry_host() {
  local image
  image="$(factory '.units[0].image // ""')"
  echo "${image%%/*}"
}

registry_user() {
  if [[ "$(factory .registry.provider)" == "digitalocean" ]]; then
    echo "${DIGITALOCEAN_ACCESS_TOKEN:-}"
  else
    echo "${REGISTRY_USERNAME:-}"
  fi
}

registry_password() {
  if [[ "$(factory .registry.provider)" == "digitalocean" ]]; then
    echo "${DIGITALOCEAN_ACCESS_TOKEN:-}"
  else
    echo "${REGISTRY_PASSWORD:-}"
  fi
}

create_namespace() {
  kubectl create namespace "$1" --dry-run=client -o yaml | kubectl apply -f -
}

create_pull_secret() {
  local namespace="$1"
  if [[ -z "$(registry_password)" ]]; then
    echo "No registry password in deploy.env, so no pull secret was created. Public images need none."
    return 0
  fi
  kubectl create secret docker-registry "$PULL_SECRET" -n "$namespace" \
    --docker-server="$(registry_host)" --docker-username="$(registry_user)" \
    --docker-password="$(registry_password)" --dry-run=client -o yaml | kubectl apply -f -
  kubectl patch serviceaccount default -n "$namespace" -p "{\"imagePullSecrets\":[{\"name\":\"${PULL_SECRET}\"}]}"
}

namespaces="$(factory '[.targets[] | select(.provider == "kubernetes") | .namespace // "default"] | unique[]')"
if [[ -z "$namespaces" ]]; then
  echo "factory.yml has no kubernetes target"
  exit 0
fi
echo "kubectl works on: $(kubectl config current-context)"
while IFS= read -r namespace; do
  create_namespace "$namespace"
  create_pull_secret "$namespace"
done <<< "$namespaces"
