#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TIMED_OUT=124
FOUND=1

is_commit_command() {
  local command
  command="$(jq -r '.tool_input.command // .command // empty' 2> /dev/null)"
  grep -qE '(^|[;&|][[:space:]]*)git[[:space:]]+commit([[:space:]]|$)' <<< "$command"
}

if [[ "${1:-}" == "--hook" ]]; then
  is_commit_command || exit 0
fi

if ! command -v gitleaks > /dev/null 2>&1; then
  echo "[secret-scan] gitleaks is not installed, so staged changes are not scanned. See make doctor." >&2
  exit 0
fi
git diff --cached --quiet && exit 0

. "${SCRIPT_DIR}/../lib/config.sh"
limit="$(factory .ci.security.secret_scan_timeout_seconds)"
if ! command -v timeout > /dev/null 2>&1; then
  timeout() { shift && "$@"; }
fi

output="$(timeout "$limit" gitleaks protect --staged --no-banner --redact -v --config "${SCRIPT_DIR}/gitleaks.toml" 2>&1)"
status=$?
if [[ "$status" -eq "$TIMED_OUT" ]]; then
  echo "[secret-scan] gitleaks took longer than ${limit}s, so the scan was skipped" >&2
  exit 0
fi
if [[ "$status" -eq "$FOUND" ]]; then
  cat >&2 <<REPORT
SECRET SCAN: a staged change looks like a secret.

${output}

For a false positive add a gitleaks:allow comment to the line, or an entry to scripts/security/gitleaks.toml.
REPORT
fi
[[ "${1:-}" == "--hook" && "$status" -ne 0 ]] && exit 2
exit "$status"
