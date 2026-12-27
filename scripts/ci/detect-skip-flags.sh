#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

SKIP_TESTS_LABEL="$(factory .ci.labels.skip_tests)"

flag_present() {
  grep -qE "$2" <<< "$1"
}

resolve_commit_msg() {
  if [ -n "${COMMIT_MSG:-}" ]; then
    printf '%s' "$COMMIT_MSG"
    return 0
  fi

  if [ "${GITHUB_EVENT_NAME:-}" = "pull_request" ]; then
    [ -n "${PR_HEAD_SHA:-}" ] || return 1
    git log -1 --format=%B "$PR_HEAD_SHA" 2>/dev/null || return 1
    return 0
  fi

  git log -1 --format=%B HEAD 2>/dev/null || return 1
}

compute_flags() {
  local msg="$1"
  local skip_tests=false skip_e2e=false skip_journey=false

  flag_present "$msg" '\[skip-tests?\]' && skip_tests=true
  flag_present "$msg" '\[skip-e2e\]' && skip_e2e=true
  flag_present "$msg" '\[skip-journey\]' && skip_journey=true

  if [ "$skip_tests" = true ]; then
    skip_e2e=true
    skip_journey=true
  fi

  printf 'skip_tests=%s\nskip_e2e=%s\nskip_journey=%s\n' \
    "$skip_tests" "$skip_e2e" "$skip_journey"
}

skip_label_action() {
  if [ "$1" = "true" ]; then
    echo "add"
  else
    echo "remove"
  fi
}

main() {
  local msg flags

  msg="$(resolve_commit_msg)" || msg=""
  flags="$(compute_flags "$msg")"

  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    printf '%s\n' "$flags" >> "$GITHUB_OUTPUT"
  fi

  printf '%s\n' "$flags"
}

[ -n "${SKIP_FLAGS_NO_MAIN:-}" ] || main "$@"
