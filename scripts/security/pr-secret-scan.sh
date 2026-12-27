#!/usr/bin/env bash

set -uo pipefail

GITLEAKS_VERSION="8.28.0"
GITLEAKS_LINUX_X64_SHA256="a65b5253807a68ac0cafa4414031fd740aeb55f54fb7e55f386acb52e6a840eb"
GITLEAKS_RELEASES="https://github.com/gitleaks/gitleaks/releases/download"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONFIG="${SCRIPT_DIR}/gitleaks.toml"

install_gitleaks() {
  local dest="$1" archive="gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz"
  mkdir -p "$dest" || return 1
  curl -fsSL -o "${dest}/${archive}" "${GITLEAKS_RELEASES}/v${GITLEAKS_VERSION}/${archive}" || return 1
  if ! echo "${GITLEAKS_LINUX_X64_SHA256}  ${dest}/${archive}" | sha256sum -c --quiet -; then
    echo "gitleaks ${GITLEAKS_VERSION} checksum mismatch" >&2
    return 1
  fi
  tar -xzf "${dest}/${archive}" -C "$dest" gitleaks && rm -f "${dest}/${archive}"
}

scan_range() {
  local base="$1" head="$2" gitleaks="${GITLEAKS_BIN:-gitleaks}"
  if ! command -v "$gitleaks" >/dev/null 2>&1; then
    echo "gitleaks not found: run pr-secret-scan.sh install <dir> or set GITLEAKS_BIN" >&2
    return 2
  fi
  "$gitleaks" git . --log-opts="${base}..${head}" --config "$CONFIG" \
    --redact --no-banner --verbose --exit-code 1
}

main() {
  local command="${1:-}"
  shift || true
  case "$command" in
    install) install_gitleaks "${1:?install directory required}" ;;
    scan) scan_range "${1:?base sha required}" "${2:?head sha required}" ;;
    *)
      echo "usage: pr-secret-scan.sh install <dir> | scan <base-sha> <head-sha>" >&2
      return 2 ;;
  esac
}

[ -n "${PR_SECRET_SCAN_NO_MAIN:-}" ] || main "$@"
