#!/usr/bin/env bash

set -uo pipefail

LIMIT=60000
CREDENTIAL='sk-[A-Za-z0-9_-]{16,}|gh[opsur]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|x-access-token:'

leaks_secret() {
  local file="$1" secret
  grep -qE "$CREDENTIAL" "$file" && return 0
  while IFS= read -r secret; do
    [[ -n "$secret" ]] || continue
    grep -qF -- "$secret" "$file" && return 0
    grep -qF -- "$(printf '%s' "$secret" | base64 | tr -d '\n')" "$file" && return 0
  done <<< "${AGENT_SECRETS:-}"
  return 1
}

FILE="${1:?comment file required}"
if leaks_secret "$FILE"; then
  printf '### CI failure analysis\n\nThe comment was withheld, because it held something that looks like a credential. See %s.\n' "${RUN_URL:-}"
else
  head -c "$LIMIT" "$FILE"
fi
if [[ "${PUSH_EXPECTED:-}" == "true" && "${PUSH_OUTCOME:-}" != "success" ]]; then
  printf '\n\n> The repair described above was **not** pushed: it was refused, or the push failed. See %s.\n' "${RUN_URL:-}"
fi
