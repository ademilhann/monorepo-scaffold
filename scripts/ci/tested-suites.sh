#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

FINGERPRINT_LENGTH=16
STATUS_DESCRIPTION_LIMIT=140
PROJECTS="$(factory '[.projects[].name] | join(" ")')"
NODE_VERSION_FILE="$(factory .ci.toolchains.node_version_file)"

without_release_version() {
  local keys
  keys="$(factory '[.units[].version.key // empty] | unique | join("|")')"
  sed -E \
    -e '/^    <version>[^<]*<\/version>$/d' \
    -e "/^  \"(${keys:-version})\": \"[^\"]*\",?\$/d"
}

manifest_content() {
  local commit="$1" type="$2" manifest="$3"
  [[ "$type" == "file" ]] || git show "${commit}:${manifest}" | without_release_version
}

tested_content() {
  local commit="$1" name="$2" path type manifest
  path="$(project "$name" .path)" || return 2
  type="$(project "$name" .version.type)" || return 2
  manifest="${path}/$(project "$name" .version.file)"
  git cat-file -e "${commit}:${manifest}" || return 1
  git ls-tree -r "$commit" -- "$path" "$NODE_VERSION_FILE" | awk -F '\t' -v manifest="$manifest" '$2 != manifest'
  manifest_content "$commit" "$type" "$manifest"
}

fingerprint() {
  local content
  content="$(tested_content "$2" "$1")" || return 1
  git hash-object --stdin <<< "$content" | cut -c "1-${FINGERPRINT_LENGTH}"
}

record() {
  local name value
  for name in "$@"; do
    value="$(fingerprint "$name" HEAD)" || return 1
    echo "${name}=${value}"
  done
}

passed_on_same_content() {
  local name="$1" records="$2" value
  value="$(fingerprint "$name" HEAD)" || return 1
  if [[ " ${records} " == *" ${name}=${value} "* ]]; then
    echo "true"
  else
    echo "false"
  fi
}

recorded_entries() {
  local name entries="" next value
  value=" $(tr '\n\t' '  ') "
  for name in $PROJECTS; do
    if [[ "$value" =~ [[:space:]](${name}=[0-9a-f]{${FINGERPRINT_LENGTH}})[[:space:]] ]]; then
      next="${entries:+${entries} }${BASH_REMATCH[1]}"
      ((${#next} <= STATUS_DESCRIPTION_LIMIT)) && entries="$next"
    fi
  done
  echo "$entries"
}

main() {
  local command="${1:-}"
  shift || true
  case "$command" in
    record) record "$@" ;;
    passed) passed_on_same_content "${1:?project required}" "${2:-}" ;;
    entries) recorded_entries ;;
    *)
      echo "usage: tested-suites.sh record <project>... | passed <project> <records> | entries < text" >&2
      return 2 ;;
  esac
}

main "$@"
