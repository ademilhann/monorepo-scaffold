#!/usr/bin/env bash

set -eo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

KUBECTL_RELEASES="https://dl.k8s.io/release"
DOCTL_RELEASES="https://github.com/digitalocean/doctl/releases"
machine="amd64"
case "$(uname -m)" in aarch64 | arm64) machine="arm64" ;; esac

install_kubectl() {
  local version
  version="$(curl -fsSL "${KUBECTL_RELEASES}/stable.txt")"
  curl -fsSLo /usr/local/bin/kubectl "${KUBECTL_RELEASES}/${version}/bin/linux/${machine}/kubectl"
  echo "$(curl -fsSL "${KUBECTL_RELEASES}/${version}/bin/linux/${machine}/kubectl.sha256")  /usr/local/bin/kubectl" | sha256sum -c --quiet -
  chmod 755 /usr/local/bin/kubectl
}

install_doctl() {
  local version
  version="$(curl -fsSLo /dev/null -w '%{url_effective}' "${DOCTL_RELEASES}/latest")"
  version="${version##*/v}"
  curl -fsSL "${DOCTL_RELEASES}/download/v${version}/doctl-${version}-linux-${machine}.tar.gz" | tar -xzC /usr/local/bin doctl
}

sign_in() {
  local cluster="$1"
  if [[ -n "$cluster" ]]; then
    command -v doctl > /dev/null || install_doctl
    doctl auth init --access-token "$DIGITALOCEAN_ACCESS_TOKEN" > /dev/null
    doctl kubernetes cluster kubeconfig save --expiry-seconds 1800 "$cluster"
    return
  fi
  if [[ -z "${KUBECONFIG:-}" ]]; then
    echo "the variable KUBECONFIG is empty" >&2
    return 1
  fi
}

if [[ "$(factory '[.targets[] | select(.provider == "kubernetes")] | length')" != "0" ]]; then
  command -v kubectl > /dev/null || install_kubectl
  sign_in "$(factory '[.targets[] | select(.provider == "kubernetes" and .auth == "digitalocean") | .cluster][0] // ""')"
fi
