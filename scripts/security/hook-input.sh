#!/usr/bin/env bash

. "$(dirname "${BASH_SOURCE[0]}")/../lib/windows.sh"

HOOK_BLOCK=2
trap '[[ $? -eq 0 ]] || exit "$HOOK_BLOCK"' EXIT

hook_block() {
  local message
  for message in "$@"; do
    echo "$message" >&2
  done
  exit "$HOOK_BLOCK"
}

read_hook_input() {
  command -v jq > /dev/null 2>&1 \
    || hook_block "BLOCKED: jq is not installed, so the guard cannot read the tool input." "Install jq and retry."
  HOOK_INPUT="$(cat)"
  [[ -n "$HOOK_INPUT" ]] || hook_block "BLOCKED: the guard received no tool input on stdin."
  jq -e 'type == "object"' <<< "$HOOK_INPUT" > /dev/null 2>&1 \
    || hook_block "BLOCKED: the guard could not parse the tool input as JSON."
}

hook_command() {
  jq -r '(.tool_input.command // .command // "") | if type == "array" then join(" ") else tostring end' <<< "$HOOK_INPUT"
}

hook_paths() {
  jq -r '.tool_input.file_path // .tool_input.path // .file_path // empty' <<< "$HOOK_INPUT"
  hook_command | sed -nE 's/^\*\*\* (Add File|Update File|Delete File|Move to): (.*)$/\2/p'
}
