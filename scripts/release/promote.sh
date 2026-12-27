#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"

CHANGELOG_FOLDER="doc/changelog"
MAIN_BRANCH="$(factory .repository.default_branch)"

switch_to_release_branch() {
  local branch="$1"
  if git ls-remote --exit-code --heads origin "$branch" > /dev/null; then
    git fetch --quiet origin "$branch"
    git checkout --quiet -B "$branch" "origin/${branch}"
  else
    git checkout --quiet -B "$branch" "$2"
  fi
}

released_changes() {
  local before="$1" ref="$2" name="$3" patterns=() pattern
  while IFS= read -r pattern; do
    patterns+=(":(glob)${pattern%/\*}/**")
  done < <(unit "$name" '.include[]')
  git log --no-merges --format='- %s' "${before}..${ref}" -- "${patterns[@]}" | grep -v '^- release(' || true
}

write_changelog() {
  local name="$1" version="$2" changes="$3" file
  file="${CHANGELOG_FOLDER}/${name}.md"
  mkdir -p "$CHANGELOG_FOLDER"
  {
    echo "# ${name}"
    echo
    echo "## ${version} - $(date -u +%F)"
    echo
    echo "${changes:-- No change was listed}"
    if [[ -f "$file" ]]; then
      tail -n +2 "$file"
    fi
  } > "${file}.new"
  mv "${file}.new" "$file"
}

promote() {
  local name="$1" level="$2" ref="$3" branch before version changes=""
  branch="$(factory .ci.branches.release_prefix)${name}"
  git fetch --quiet origin "$MAIN_BRANCH"
  ref="$(git rev-parse --verify "${ref:-origin/${MAIN_BRANCH}}^{commit}")"
  switch_to_release_branch "$branch" "$ref"
  before="$(git merge-base HEAD "$ref")"
  git merge --quiet -X theirs --no-edit "$ref" >&2
  changes="$(released_changes "$before" "$ref" "$name")"
  version="$(VERSION_ROOT="$(git rev-parse --show-toplevel)" node "${SCRIPT_DIR}/version.mjs" bump "$name" "$level")"
  write_changelog "$name" "$version" "$changes"
  git add -A -- "$(unit "$name" .path)" "$CHANGELOG_FOLDER"
  git commit --quiet --no-verify -m "release(${name}): ${version}" ${CALLER_DEPLOYS:+-m "[skip ci]"}
  if [[ "${NO_PUSH:-}" != "1" ]]; then
    git push --quiet origin "$branch"
  fi
  echo "$version"
}

if [[ $# -lt 2 ]]; then
  echo "usage: promote.sh <unit> patch|minor|major|ota [<commit>]" >&2
  exit 2
fi
unit "$1" .name > /dev/null || {
  echo "\"$1\" is not a unit of factory.yml" >&2
  exit 2
}
promote "$1" "$2" "${3:-}"
