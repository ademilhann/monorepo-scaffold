#!/usr/bin/env bash

set -uo pipefail

MIGRATIONS=":(glob)**/db/migration/**"
CONFLICT=3
NOTHING_TO_REVERT=4

is_merge_commit() {
  git rev-parse --quiet --verify "$1^2" > /dev/null
}

discard_changes() {
  git revert --quit
  git reset --quiet --hard HEAD
}

keep_applied_migrations() {
  local path
  while IFS= read -r -d '' path; do
    git checkout --quiet HEAD -- "$path" || return 1
  done < <(git diff --cached --name-only --no-renames --diff-filter=DM -z HEAD -- "$MIGRATIONS")
}

revert_merge() {
  local merge_sha="$1" pr="$2"
  local -a mainline=()
  if is_merge_commit "$merge_sha"; then
    mainline=(--mainline 1)
  fi

  if ! git revert --no-commit ${mainline[@]+"${mainline[@]}"} "$merge_sha"; then
    discard_changes
    echo "::error::reverting ${merge_sha} conflicts with later work on main" >&2
    return "$CONFLICT"
  fi

  keep_applied_migrations || return 1
  if git diff --cached --quiet HEAD; then
    discard_changes
    echo "::warning::${merge_sha} changed nothing but migrations; there is nothing to revert" >&2
    return "$NOTHING_TO_REVERT"
  fi
  git commit --quiet -m "fix(all): roll back PR #${pr}"
}

revert_merge "${1:?merge commit required}" "${2:?pull request number required}"
