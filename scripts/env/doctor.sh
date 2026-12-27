#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
MINIMUM_NODE=22
failed=0

pass() {
  printf '  ok    %s\n' "$1"
}

warn() {
  printf '  note  %s\n        %s\n' "$1" "$2"
}

fail() {
  printf '  FAIL  %s\n        fix: %s\n' "$1" "$2" >&2
  failed=1
}

has() {
  command -v "$1" > /dev/null 2>&1
}

need() {
  local tool="$1" fix="$2"
  if has "$tool"; then
    pass "$tool"
  else
    fail "${tool} is not installed" "$fix"
  fi
}

want() {
  local tool="$1" reason="$2"
  if has "$tool"; then
    pass "$tool"
  else
    warn "${tool} is not installed" "$reason"
  fi
}

major_of() {
  grep -oE '[0-9]+' <<< "$1" | head -1
}

check_node() {
  local expected have
  expected="$(tr -d 'v[:space:]' < "${ROOT}/.nvmrc" | cut -d. -f1)"
  if ! has node; then
    fail "node is not installed" "install Node ${expected}, for example: nvm install ${expected}"
    return
  fi
  have="$(major_of "$(node -v)")"
  if [[ "$have" == "$expected" ]]; then
    pass "node ${have}, the version of .nvmrc"
  elif [[ "$have" -ge "$MINIMUM_NODE" ]]; then
    warn "node is ${have}, CI uses ${expected}" "nvm install ${expected}"
  else
    fail "node is ${have}, CI uses ${expected}" "nvm install ${expected}"
  fi
}

check_java() {
  local expected have
  expected="$(factory .ci.toolchains.java)"
  need mvn "install Maven, for example: brew install maven"
  has mvn || return
  have="$(mvn -v 2> /dev/null | sed -nE 's/^Java version: ([0-9]+).*/\1/p')"
  if [[ "$have" == "$expected" ]]; then
    pass "Maven builds on JDK ${have}"
  else
    fail "Maven builds on JDK ${have:-unknown}, CI uses ${expected}" "point JAVA_HOME at a JDK ${expected} and restart the terminal and the IDE"
  fi
}

check_python() {
  local expected have
  expected="$(factory .ci.toolchains.python)"
  need python3 "install Python ${expected}"
  has python3 || return
  have="$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
  if [[ "$have" == "$expected" ]]; then
    pass "python ${have}"
  else
    warn "python is ${have}, CI uses ${expected}" "uv python install ${expected}, or your package manager"
  fi
}

uses_stack() {
  factory '.projects[].stack' | grep -xE "$1" > /dev/null
}

uses_provider() {
  factory '.targets[].provider' | grep -x "$1" > /dev/null
}

echo "Everyone"
need git "install git"
need make "install GNU make"
check_node
need jq "install jq, the scripts read factory.yml with it"
want gitleaks "the commit hook cannot look for secrets: brew install gitleaks"
want gh "make init and make factory-github set GitHub up with it: https://cli.github.com"
want docker "make deploy and the image builds need it"
if [[ "$(git -C "$ROOT" config core.hooksPath)" == ".githooks" ]]; then
  pass "git hooks are on"
else
  warn "git hooks are off" "make install-hooks"
fi

if ! has node || ! has jq; then
  exit 1
fi
. "${SCRIPT_DIR}/../lib/config.sh"

echo "Projects"
if uses_stack kotlin; then check_java; fi
if uses_stack 'go|ai|requests'; then need go "install Go: https://go.dev/dl"; fi
if uses_stack python; then check_python; fi

echo "Deploy from this machine"
if uses_provider kubernetes; then want kubectl "only make deploy and make k8s-bootstrap need it"; fi
want curl "the smoke check needs it"

echo "Coding agents"
while IFS= read -r tool; do
  [[ -n "$tool" ]] || continue
  case "$tool" in
    cursor) want cursor-agent "the Cursor editor works without it; reviews from the terminal do not" ;;
    *) want "$tool" "factory.yml lists it under agents.tools" ;;
  esac
done < <(factory '.agents.tools[]')

if [[ "$failed" -ne 0 ]]; then
  echo
  echo "Fix the lines marked FAIL and run make doctor again."
fi
exit "$failed"
