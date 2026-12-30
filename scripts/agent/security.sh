#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"

RANGE="${1:?range required}"
HEADING="## Security review"
DIFF_LIMIT="$(factory '.ci.review.max_diff_lines // 3000')"

export AGENT_JOB="${AGENT_JOB:-security_review}"

described_change() {
  local diff
  diff="$(git diff "$RANGE" -- ':!*package-lock.json' ':!*go.sum')"
  printf 'RANGE\n%s\n\nCHANGED FILES\n%s\n\nDIFF\n' "$RANGE" "$(git diff --stat "$RANGE")"
  if (($(wc -l <<< "$diff") > DIFF_LIMIT)); then
    echo "The diff is longer than ${DIFF_LIMIT} lines. Read the files listed above instead."
  else
    echo "$diff"
  fi
}

if git diff --quiet "$RANGE" -- ':!*.md'; then
  exit 0
fi
report="$(described_change | bash "${SCRIPT_DIR}/role.sh" security)" || {
  echo "[security] the agent gave no answer, so the change was not reviewed" >&2
  exit 0
}
[[ -z "$report" ]] || printf '%s\n\n%s\n' "$HEADING" "$report"
