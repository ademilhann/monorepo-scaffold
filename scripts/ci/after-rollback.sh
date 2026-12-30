#!/usr/bin/env bash

set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"
. "${SCRIPT_DIR}/../host/host.sh"

LOCK_LABEL="$(factory .ci.labels.release_lock)"
HEADING="$(factory .ci.release.manual_steps_heading)"
BRANCH="$(factory '.ci.branches.agent_prefixes[0]')revert-pr-${PR_NUMBER:?}"
CONFLICT=3
NOTHING_TO_REVERT=4

lock_units() {
  local title
  title="Release lock: $(host pull_name "$PR_NUMBER") was taken back"
  {
    bash "${SCRIPT_DIR}/release-lock.sh" marker "$UNITS"
    echo "The release of $(host pull_name "$PR_NUMBER") was taken back. Broken: \`${REASON}\` · [workflow run]($(host run_url))"
    echo
    echo "$SUMMARY"
    echo
    echo "While this lock is open, these units are not released: ${UNITS}. A pull request with \`Closes #<this issue>\` in its description passes, and its merge closes the lock."
  } > lock.md
  host locks "$LOCK_LABEL" | jq --arg title "$title" '[.[] | select(.title == $title)][0] // empty' > issue.json
  if [[ -s issue.json ]]; then
    host comment_lock "$(jq -r .number issue.json)" lock.md
  else
    host open_lock "$LOCK_LABEL" "$title" lock.md > issue.json
  fi
  put number "$(jq -r .number issue.json)"
  put url "$(jq -r .url issue.json)"
}

revert_merge() {
  local code=0
  put branch "$BRANCH"
  if [[ -n "$IRREVERSIBLE" ]]; then
    put result irreversible
    return 0
  fi
  if git ls-remote --exit-code --heads origin "$BRANCH" > /dev/null; then
    put result pushed
    return 0
  fi
  git switch -c "$BRANCH"
  bash "${SCRIPT_DIR}/revert-merge.sh" "$MERGE_SHA" "$PR_NUMBER" || code=$?
  case "$code" in
    0)
      git push origin "$BRANCH"
      put result pushed ;;
    "$CONFLICT") put result conflict ;;
    "$NOTHING_TO_REVERT") put result nothing ;;
    *) return "$code" ;;
  esac
}

open_revert() {
  local url
  {
    echo "## Summary"
    echo
    echo "Reverts $(host pull_name "$PR_NUMBER"), because it broke production: \`${REASON}\`. Migrations that already ran stay in place."
    echo
    echo "Closes #${LOCK}"
    echo
    echo "## ${HEADING}"
    echo
    echo "None."
  } > revert.md
  url="$(host pull_of_branch "$BRANCH")"
  [[ -n "$url" ]] || url="$(host open_pull "$BRANCH" "fix(all): roll back PR $(host pull_name "$PR_NUMBER")" revert.md)"
  put url "$url"
}

next_step() {
  local fix="Write \`Closes #${LOCK}\` in the description of the pull request that fixes it."
  if [[ -n "$PR_URL" ]]; then
    echo "The revert is ready: ${PR_URL}. Its merge cleans the default branch and opens the lock."
    return
  fi
  case "$RESULT" in
    irreversible) echo "No revert was opened, because the old code cannot run on the changed database. ${fix}" ;;
    conflict) echo "No revert was opened, because it conflicts with later work. ${fix}" ;;
    nothing) echo "There is no code to revert: the pull request held only migrations. ${fix}" ;;
    *) echo "The revert could not be opened. The workflow run says why." ;;
  esac
}

say_outcome() {
  local next
  next="$(next_step)"
  if [[ -n "$LOCK" ]]; then
    echo "$next" > next.md
    host comment_lock "$LOCK" next.md
    put summary "${next}"$'\n'"Release lock: ${LOCK_URL}"
  else
    put summary "${next}"$'\n'"The release lock could not be opened. The next release of the same unit may bring the error back."
  fi
}

case "${1:-}" in
  lock) lock_units ;;
  revert) revert_merge ;;
  open) open_revert ;;
  outcome) say_outcome ;;
  *)
    echo "usage: after-rollback.sh lock | revert | open | outcome" >&2
    exit 2 ;;
esac
