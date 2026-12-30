#!/usr/bin/env bash

set -eo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/kit.sh"

if [[ "$FLOWS" != "true" ]]; then
  echo "This change does not touch a critical flow."
  exit 0
fi
path="$(project "$(factory .ci.flows.project)" .path)"
make -C "$path" install
make -C "$path" "$(factory .ci.flows.target)"
mkdir -p "${NOTES}/passed"
touch "${NOTES}/passed/flows"
