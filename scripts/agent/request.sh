#!/usr/bin/env bash

set -euo pipefail

ARTIFACT="request-result"
PATCH="change.patch"

resume() {
  local previous="$1" folder="$2"
  mkdir -p "$folder"
  gh run download "$previous" --name "$ARTIFACT" --dir "$folder"
  rm -f "${folder}/result.json"
  [[ ! -s "${folder}/${PATCH}" ]] || git apply --3way --index "${folder}/${PATCH}"
}

prepare() {
  local folder mark
  mkdir -p "$1"
  folder="$(cd "$1" && pwd)"
  mark="ORDER_$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
  {
    echo "folder=${folder}"
    echo "text<<${mark}"
    printf '%s\n\nThe output folder of this task is %s\n' "$ORDER" "$folder"
    echo "$mark"
  } >> "$GITHUB_OUTPUT"
}

finish() {
  local folder="$1" base="$2"
  git add -A
  git diff --cached --binary "$(git merge-base HEAD "$base")" > "${folder}/${PATCH}"
}

case "${1:-}" in
  resume | prepare | finish) "$@" ;;
  *)
    echo "usage: request.sh resume <run> <folder> | prepare <folder> | finish <folder> <base>" >&2
    exit 2 ;;
esac
