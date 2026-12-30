#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export REPAIR_GUARD_NO_MAIN=1
. "${SCRIPT_DIR}/repair-guard.sh"

PREFIX="$(factory '.ci.branches.agent_prefixes[0]')"
REVERT_BRANCH="${PREFIX}revert-pr-"
RETRO_BRANCH="${PREFIX}retro-"
HEADING="$(factory .ci.release.manual_steps_heading)"
RETRO_PATHS=("AGENTS.md" "*/AGENTS.md" "tasks/lessons.md")
read_list TEST_PATHS ".ci.risk.tests[]"

repairs_in() {
  awk -F'\t' -v email="$REPAIR_AUTHOR_EMAIL" '$2 == email { print $1 }' "$1"
}

is_studied() {
  git rev-parse --quiet --verify "refs/remotes/origin/${RETRO_BRANCH}$1" > /dev/null
}

cause_of() {
  local number="$1" branch="$2" commits="$3"
  if [[ "$branch" == "$RETRO_BRANCH"* ]] || is_studied "$number"; then
    echo "none"
  elif [[ "$branch" == "$REVERT_BRANCH"* ]]; then
    echo "rolled_back"
  elif [[ -n "$(repairs_in "$commits")" ]]; then
    echo "repaired"
  else
    echo "none"
  fi
}

path_outside() {
  local path
  while IFS= read -r -d '' path; do
    matches_any "$path" "${RETRO_PATHS[@]}" "${TEST_PATHS[@]}" || {
      echo "$path"
      return
    }
  done < <(git diff --name-only --no-renames -z "$1" "$2")
}

retro_refusal() {
  local base="$1" tip="$2" refusal outside
  refusal="$(push_refusal "$base" "$tip")"
  if [[ -n "$refusal" ]]; then
    echo "$refusal"
    return
  fi
  outside="$(path_outside "$base" "$tip")"
  [[ -z "$outside" ]] || echo "it changes ${outside}, and a retro may only add tests and rules"
}

title_of() {
  local type="docs"
  [[ -z "$(git diff --name-only "$2" "$3" -- ':!*.md')" ]] || type="test"
  echo "${type}(all): learn from pull request $1"
}

body_of() {
  local number="$1" cause="$2" text="$3" reason="its checks failed and an agent had to repair it"
  [[ "$cause" != "rolled_back" ]] || reason="it takes back a release that broke production"
  cat <<BODY
## Summary

Pull request #${number} taught something: ${reason}. An agent looked for the test or the rule that was missing. Keep what is right and close this pull request if nothing is.

$(cat "$text")

## ${HEADING}

None.
BODY
}

case "${1:-}" in
  branch) echo "${RETRO_BRANCH}${2:?number required}" ;;
  cause) cause_of "${2:?number required}" "${3:?branch required}" "${4:?commits required}" ;;
  repairs) repairs_in "${2:?commits required}" ;;
  refusal) retro_refusal "${2:?base required}" "${3:?tip required}" ;;
  title) title_of "${2:?number required}" "${3:?base required}" "${4:?tip required}" ;;
  body) body_of "${2:?number required}" "${3:?cause required}" "${4:?text required}" ;;
  *)
    echo "usage: retro.sh branch <n> | cause <n> <branch> <commits> | repairs <commits> | refusal <base> <tip> | title <n> <base> <tip> | body <n> <cause> <text>" >&2
    exit 2 ;;
esac
