#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${tests_dir}/../../ci/tests/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
home="${work_dir}/home of ada"

add_jdk() {
  local place="$1" version="$2"
  mkdir -p "${place}/bin"
  printf 'IMPLEMENTOR="Test"\nJAVA_VERSION="%s"\n' "$version" > "${place}/release"
  printf '#!/bin/sh\n' > "${place}/bin/javac"
  chmod +x "${place}/bin/javac"
}

find_jdk() {
  HOME="$home" JAVA_HOME="${current:-}" bash "${tests_dir}/../jdk.sh" "$1"
}

mac_jdk="${home}/Library/Java/JavaVirtualMachines/temurin-91.jdk/Contents/Home"
add_jdk "$mac_jdk" 91.0.1
add_jdk "${home}/.sdkman/candidates/java/92-tem" 92
add_jdk "${home}/.jdks/other" 90.0.2
add_jdk "${work_dir}/current" 91.0.3
mkdir -p "${home}/.jdks/runtime-only"
echo 'JAVA_VERSION="93.0.1"' > "${home}/.jdks/runtime-only/release"

current="${home}/.jdks/other"
assert_eq "the wanted JDK is found while JAVA_HOME points at another one" "$mac_jdk" "$(find_jdk 91)"
assert_eq "a version without a dot counts too" "${home}/.sdkman/candidates/java/92-tem" "$(find_jdk 92)"
current="${work_dir}/current"
assert_eq "JAVA_HOME wins when it has the wanted version" "$current" "$(find_jdk 91)"
find_jdk 93 > /dev/null
assert_eq "a runtime without a compiler does not count" "1" "$?"
find_jdk 9 > /dev/null
assert_eq "9 is not 90" "1" "$?"

finish
