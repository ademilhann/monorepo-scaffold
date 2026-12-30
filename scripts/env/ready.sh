#!/usr/bin/env bash

set -uo pipefail

NODE_LEAST_MAJOR=22
NODE_LEAST_MINOR=18
WINGET_IDS="git=Git.Git make=ezwinports.make jq=jqlang.jq node=OpenJS.NodeJS.LTS"
NODE_PAGE="https://nodejs.org/en/download"

is_windows() {
  [[ "${OSTYPE:-}" == msys* || "${OSTYPE:-}" == cygwin* ]]
}

has() {
  command -v "$1" > /dev/null 2>&1
}

is_node_ready() {
  local version major minor
  has node || return 1
  version="$(node -v 2> /dev/null)"
  version="${version#v}"
  major="${version%%.*}"
  minor="${version#*.}"
  minor="${minor%%.*}"
  [[ "$major" =~ ^[0-9]+$ && "$minor" =~ ^[0-9]+$ ]] || return 1
  ((major > NODE_LEAST_MAJOR || (major == NODE_LEAST_MAJOR && minor >= NODE_LEAST_MINOR)))
}

is_ready() {
  if [[ "$1" == "node" ]]; then is_node_ready; else has "$1"; fi
}

purpose_of() {
  case "$1" in
    make) echo "starts every command" ;;
    git) echo "keeps the history of your product" ;;
    jq) echo "reads the settings of the factory" ;;
    node) echo "Node.js ${NODE_LEAST_MAJOR}.${NODE_LEAST_MINOR} or newer, runs the factory itself" ;;
  esac
}

missing_tools() {
  local tool missing=""
  for tool in git $(is_windows && echo make) jq node; do
    is_ready "$tool" || missing="${missing:+${missing} }${tool}"
  done
  printf '%s' "$missing"
}

winget_for() {
  local tool pair command=""
  for tool in $1; do
    for pair in $WINGET_IDS; do
      [[ "$pair" == "${tool}="* ]] && command="${command:+${command} && }winget install --exact --id ${pair#*=}"
    done
  done
  echo "$command"
}

learn_new_programs() {
  hash -r
  is_windows || return 0
  PATH="${PATH}:$(cygpath -u -p "$(powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','User') + ';' + [Environment]::GetEnvironmentVariable('Path','Machine')" | tr -d '\r')")"
}

installer_for() {
  local tools="$1" without_node
  without_node="${tools%node}"
  without_node="${without_node% }"
  if has brew; then
    echo "brew install ${tools}"
  elif is_windows && has winget; then
    winget_for "$tools"
  elif has apt-get && [[ -n "$without_node" ]]; then
    echo "sudo apt-get install -y ${without_node}"
  fi
}

say_by_hand() {
  if [[ " $1 " == *" node "* ]] && ! has brew && ! has winget; then
    echo "Get Node.js here: ${NODE_PAGE}"
  fi
  if [[ "$(uname -s)" == "Darwin" ]] && ! has brew; then
    echo "On a Mac, Homebrew installs all of them: https://brew.sh, then: brew install $1"
  fi
}

offer() {
  local command="$1" answer=""
  if [[ ! -t 0 ]]; then
    echo "Install with: ${command}"
    return
  fi
  printf 'Install now with "%s"? [Y/n] ' "$command"
  read -r answer || answer="n"
  [[ "$answer" =~ ^[nN] ]] || bash -c "$command"
}

main() {
  local missing command tool
  missing="$(missing_tools)"
  [[ -n "$missing" ]] || return 0
  echo "Before the first step this computer needs:"
  for tool in $missing; do
    printf '  %-5s %s\n' "$tool" "$(purpose_of "$tool")"
  done
  command="$(installer_for "$missing")"
  if [[ -n "$command" ]]; then
    echo
    offer "$command"
  fi
  learn_new_programs
  missing="$(missing_tools)"
  [[ -n "$missing" ]] || return 0
  echo
  say_by_hand "$missing"
  echo "Still missing: ${missing}. Install it, open a new terminal window and start again."
  return 1
}

main
