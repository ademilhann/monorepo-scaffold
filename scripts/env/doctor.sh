#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
MINIMUM_NODE=22
failed=0
as_table=0
[[ "${1:-}" == "--table" ]] && as_table=1

row() {
  printf '%s\t%s\t%s\t%s\n' "$1" "$2" "$3" "${4:-}"
}

title() {
  [[ "$as_table" -eq 1 ]] || echo "$1"
}

pass() {
  if [[ "$as_table" -eq 1 ]]; then row ok "$1" "$2"; return; fi
  printf '  ok    %s\n' "$2"
}

warn() {
  if [[ "$as_table" -eq 1 ]]; then row note "$1" "$2" "$3"; return; fi
  printf '  note  %s\n        %s\n' "$2" "$3"
}

fail() {
  failed=1
  if [[ "$as_table" -eq 1 ]]; then row fail "$1" "$2" "$3"; return; fi
  printf '  FAIL  %s\n        fix: %s\n' "$2" "$3" >&2
}

has() {
  command -v "$1" > /dev/null 2>&1
}

need() {
  local tool="$1" fix="$2"
  if has "$tool"; then
    pass "$tool" "$tool"
  else
    fail "$tool" "${tool} is not installed" "$fix"
  fi
}

want() {
  local tool="$1" reason="$2"
  if has "$tool"; then
    pass "$tool" "$tool"
  else
    warn "$tool" "${tool} is not installed" "$reason"
  fi
}

major_of() {
  grep -oE '[0-9]+' <<< "$1" | head -1
}

check_node() {
  local expected have
  expected="$(tr -d 'v[:space:]' < "${ROOT}/.nvmrc" | cut -d. -f1)"
  if ! has node; then
    fail node "node is not installed" "install Node ${expected}, for example: nvm install ${expected}"
    return
  fi
  have="$(major_of "$(node -v)")"
  if [[ "$have" == "$expected" ]]; then
    pass node "node ${have}, the version of .nvmrc"
  elif [[ "$have" -ge "$MINIMUM_NODE" ]]; then
    warn node "node is ${have}, CI uses ${expected}" "nvm install ${expected}"
  else
    fail node "node is ${have}, CI uses ${expected}" "nvm install ${expected}"
  fi
}

check_java() {
  local expected home have
  expected="$(factory .ci.toolchains.java)"
  need mvn "install Maven, for example: brew install maven"
  if home="$(bash "${SCRIPT_DIR}/jdk.sh" "$expected")"; then
    pass java "JDK ${expected}, in ${home}"
    return
  fi
  have="$(java -version 2>&1 | sed -nE 's/.*version "([0-9]+).*/\1/p' | head -1)"
  fail java "JDK ${expected} is not installed${have:+, this computer has ${have}}" "install JDK ${expected}: https://adoptium.net/temurin/releases/?version=${expected}"
}

check_python() {
  local expected have
  expected="$(factory .ci.toolchains.python)"
  need python3 "install Python ${expected}"
  has python3 || return
  have="$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
  if [[ "$have" == "$expected" ]]; then
    pass python3 "python ${have}"
  else
    warn python3 "python is ${have}, CI uses ${expected}" "uv python install ${expected}, or your package manager"
  fi
}

uses_stack() {
  factory '.projects[].stack' | grep -xE "$1" > /dev/null
}

uses_provider() {
  factory '.targets[].provider' | grep -x "$1" > /dev/null
}

title "Everyone"
need git "install git"
need make "install GNU make"
check_node
need jq "install jq, the scripts read factory.yml with it"
want gitleaks "the commit hook cannot look for secrets: brew install gitleaks"
want gh "make init-doctor sets GitHub up with it: https://cli.github.com"
want docker "make deploy and the image builds need it"
if [[ "$(git -C "$ROOT" config core.hooksPath)" == ".githooks" ]]; then
  pass hooks "git hooks are on"
else
  warn hooks "git hooks are off" "make install-hooks"
fi

if ! has node || ! has jq; then
  exit 1
fi
. "${SCRIPT_DIR}/../lib/config.sh"

title "Projects"
if uses_stack kotlin; then check_java; fi
if uses_stack 'go|ai|requests'; then need go "install Go: https://go.dev/dl"; fi
if uses_stack python; then check_python; fi

title "Deploy from this machine"
if uses_provider kubernetes; then want kubectl "make init-doctor and make deploy reach the cluster with it"; fi
want curl "the smoke check needs it"

title "Coding agents"
while IFS= read -r tool; do
  [[ -n "$tool" ]] || continue
  case "$tool" in
    cursor) want cursor-agent "the Cursor editor works without it; reviews from the terminal do not" ;;
    *) want "$tool" "factory.yml lists it under agents.tools" ;;
  esac
done < <(factory '.agents.tools[]')

if [[ "$failed" -ne 0 && "$as_table" -eq 0 ]]; then
  echo
  echo "Fix the lines marked FAIL and run make doctor again. make init-doctor can install most of them."
fi
exit "$failed"
