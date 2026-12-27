#!/usr/bin/env bash

set -euo pipefail

if [[ -z "${CHROMIUM_PATH:-}" ]]; then
  npm --prefix ui exec -- playwright install chromium
fi
