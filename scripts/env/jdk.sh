#!/usr/bin/env bash

set -uo pipefail

VERSION="${1:?usage: jdk.sh <major version>}"

is_wanted() {
  [[ -x "$1/bin/javac" ]] && grep -qE "^JAVA_VERSION=\"${VERSION}[.\"]" "$1/release" 2> /dev/null
}

places=(
  "${JAVA_HOME:-/nowhere}"
  /Library/Java/JavaVirtualMachines/*/Contents/Home
  "$HOME"/Library/Java/JavaVirtualMachines/*/Contents/Home
  /opt/homebrew/opt/openjdk*/libexec/openjdk.jdk/Contents/Home
  /usr/local/opt/openjdk*/libexec/openjdk.jdk/Contents/Home
  /home/linuxbrew/.linuxbrew/opt/openjdk*/libexec
  /usr/lib/jvm/*
  "/c/Program Files/Eclipse Adoptium"/jdk-*
  "/c/Program Files/Java"/*
  "/c/Program Files/Microsoft"/jdk-*
  "$HOME"/.sdkman/candidates/java/*
  "$HOME"/.jdks/*
  "$HOME"/.asdf/installs/java/*
  "$HOME"/.local/share/mise/installs/java/*
)

for place in "${places[@]}"; do
  if is_wanted "$place"; then
    echo "$place"
    exit 0
  fi
done
exit 1
