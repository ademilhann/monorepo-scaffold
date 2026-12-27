#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

REFUSED_LABEL="$(factory .ci.labels.release_refused)"

{
  echo "<!-- release-on-approval -->"
  cat
} | gh pr comment "$PR_NUMBER" --body-file -

if [[ "${MODE:-}" == "merged" ]]; then
  gh api "repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/labels" -f "labels[]=${REFUSED_LABEL}" > /dev/null
fi

if [[ -n "${GITHUB_ENV:-}" ]]; then
  echo "REFUSED=true" >> "$GITHUB_ENV"
fi
exit 1
