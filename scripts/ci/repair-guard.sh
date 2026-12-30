#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

REPAIR_AUTHOR_EMAIL="github-actions[bot]@users.noreply.github.com"
REPAIR_BUDGET="$(factory .ci.repair.max_attempts)"
read_list REPAIR_FORBIDDEN_PATHS ".ci.repair.protected_paths[]"
CI_SKIP_FLAG='\[(skip[ -](ci|actions|tests?|e2e|journey)|(ci|actions)[ -]skip|no[ -]ci)\]|^skip-checks:[[:space:]]*true'

repair_attempts() {
  local base="$1" tip="$2"
  git log --format=%ae "${base}..${tip}" | grep -cxF "$REPAIR_AUTHOR_EMAIL"
}

repair_mode() {
  local base="$1" tip="$2"
  if [ "$(repair_attempts "$base" "$tip")" -ge "$REPAIR_BUDGET" ]; then
    echo "comment"
  else
    echo "repair"
  fi
}

repair_level() {
  if [ "$(repair_attempts "$1" "$2")" -gt 0 ]; then
    echo "hard"
  else
    echo "normal"
  fi
}

touches_protected_path() {
  local path
  while IFS= read -r -d '' path; do
    matches_any "$path" "${REPAIR_FORBIDDEN_PATHS[@]}" && return 0
  done < <(git diff --name-only --no-renames -z "$1" "$2")
  return 1
}

push_refusal() {
  local failed="$1" tip="$2"
  if [ "$(git rev-parse "$failed")" = "$(git rev-parse "$tip")" ]; then
    echo "no repair commit"
  elif ! git merge-base --is-ancestor "$failed" "$tip"; then
    echo "history rewritten"
  elif [ -n "$(git log --format=%ae "${failed}..${tip}" | grep -vxF "$REPAIR_AUTHOR_EMAIL")" ]; then
    echo "commit not authored by the repair identity"
  elif touches_protected_path "$failed" "$tip"; then
    echo "repair touches CI configuration"
  elif [ -n "$(git log --format=%B "${failed}..${tip}" | grep -iE "$CI_SKIP_FLAG")" ]; then
    echo "repair disables CI"
  fi
}

main() {
  local command="${1:-}"
  shift || true
  case "$command" in
    mode) repair_mode "${1:?base ref required}" "${2:-HEAD}" ;;
    level) repair_level "${1:?base ref required}" "${2:-HEAD}" ;;
    push-refusal) push_refusal "${1:?failed sha required}" "${2:?repair tip required}" ;;
    *)
      echo "usage: repair-guard.sh mode|level <base-ref> [<tip>] | push-refusal <failed-sha> <tip>" >&2
      return 2 ;;
  esac
}

[ -n "${REPAIR_GUARD_NO_MAIN:-}" ] || main "$@"
