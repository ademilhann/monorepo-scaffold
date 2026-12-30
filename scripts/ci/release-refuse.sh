#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"
. "${SCRIPT_DIR}/../host/host.sh"

REASON="$(mktemp)"
trap 'rm -f "$REASON"' EXIT
{
  echo "<!-- release-on-approval -->"
  cat
} > "$REASON"
cat "$REASON"
host comment "$PR_NUMBER" "$REASON"

if [[ "${MODE:-}" == "merged" ]]; then
  host label "$PR_NUMBER" "$(factory .ci.labels.release_refused)"
fi

if [[ -n "${FACTORY_ENV:-${GITHUB_ENV:-}}" ]]; then
  echo "REFUSED=true" >> "${FACTORY_ENV:-$GITHUB_ENV}"
fi
exit 1
