#!/usr/bin/env bash

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"

UNITS="${UNITS:-}"
IRREVERSIBLE="${IRREVERSIBLE:-}"

last_wave_first() {
  factory --arg units "$UNITS" '
    [.units[] | select((.name | IN($units | split(" ")[])) and (.provider | IN("kubernetes", "railway", "coolify")))]
    | sort_by(-.wave)[] | .name'
}

rollback() {
  bash "${ROLLBACK_SCRIPT:-${SCRIPT_DIR}/release-rollback.sh}" "$1" "$2" < "$VERSIONS_FILE"
}

keep_irreversible() {
  local name="$1"
  if [[ "$(rollback live "$name")" == "previous" ]]; then
    echo "- 🚨 ${name}: the new version never started, so the platform kept the previous one. If the database has changed, that version may fail: a fix is needed now"
  else
    echo "- ⚠️ ${name}: not taken back. The previous version cannot run after the migration of this release, so a fix is needed"
  fi
}

roll_back() {
  local name failed=0
  for name in $(last_wave_first); do
    if [[ " ${IRREVERSIBLE} " == *" ${name} "* ]]; then
      keep_irreversible "$name"
      continue
    fi
    case "$(rollback restore "$name")" in
      restored) echo "- ✅ ${name}: back on the previous version" ;;
      unchanged) echo "- ⏭️ ${name}: already on the previous version" ;;
      first) echo "- ⚠️ ${name}: this was its first release, so there is no earlier version" ;;
      *)
        echo "- ❌ ${name}: could not be taken back"
        failed=1 ;;
    esac
  done
  return "$failed"
}

VERSIONS_FILE="${1:?file with the noted versions required}"
roll_back
