#!/usr/bin/env bash

is_windows() {
  [[ "${OSTYPE:-}" == msys* || "${OSTYPE:-}" == cygwin* ]]
}

if is_windows; then
  jq() {
    command jq --binary "$@"
  }
  export -f jq
fi
