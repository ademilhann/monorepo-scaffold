#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${tests_dir}/../../ci/tests/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
bash_path="$(command -v bash)"

computer_with() {
  rm -rf "${work_dir:?}/bin"
  mkdir -p "${work_dir}/bin"
  local tool
  for tool in uname "$@"; do ln -s "$(command -v "$tool" || echo /bin/true)" "${work_dir}/bin/${tool}"; done
}

add_program() {
  printf '#!%s\n%s\n' "$bash_path" "$2" > "${work_dir}/bin/$1"
  chmod +x "${work_dir}/bin/$1"
}

ready() {
  OSTYPE="${1:-linux-gnu}" PATH="${work_dir}/bin" "$bash_path" "${tests_dir}/../ready.sh" < /dev/null 2>&1
}

computer_with git jq
add_program node 'echo v22.18.0'
assert_eq "nothing is said when everything is there" "" "$(ready)"

add_program node 'echo v22.17.1'
said="$(ready)"
assert_eq "an old Node.js stops the first step" "1" "$(ready > /dev/null; echo $?)"
assert_has "it says which one is needed" "Node.js 22.18 or newer" "$said"
assert_has "and where to get it" "https://nodejs.org" "$said"

add_program node 'echo v26.0.0'
assert_eq "a newer Node.js is fine" "0" "$(ready > /dev/null; echo $?)"

computer_with
add_program apt-get ''
said="$(ready)"
assert_has "apt installs what it has" "sudo apt-get install -y git jq" "$said"
assert_has "and Node.js comes from its own page" "Get Node.js here" "$said"

computer_with git
add_program brew ''
assert_has "Homebrew installs everything" "brew install jq node" "$(ready)"

computer_with git make tr
add_program winget ''
add_program cygpath ''
add_program powershell ''
said="$(ready msys)"
assert_has "Windows installs with winget" "winget install --exact --id jqlang.jq && winget install --exact --id OpenJS.NodeJS.LTS" "$said"

finish
