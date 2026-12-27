#!/usr/bin/env bash
# ota-precheck.sh <channel> [platform...]
# An update over the air reaches only the apps whose native fingerprint matches. This compares the
# working tree with the builds on the channel, because `eas update` happily publishes to nobody.
# Exit 0: the update reaches the installed apps. Exit 3: the native side changed, a store build is
# needed. Exit 1: the question could not be answered, which never counts as a yes.
set -euo pipefail

channel="${1:-}"
if [[ -z "$channel" ]]; then
  echo "usage: ota-precheck.sh <channel> [platform...]" >&2
  exit 2
fi
shift

platforms=("$@")
if [[ ${#platforms[@]} -eq 0 ]]; then
  platforms=(ios android)
fi

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ ! -d "$project_dir/node_modules" ]]; then
  echo "::error::node_modules is missing: run 'npm install' in $project_dir first."
  echo "::error::Without it eas-cli cannot resolve the Expo config and every query fails."
  exit 1
fi

extract_json() {
  node -e '
    let raw = "";
    process.stdin.on("data", c => (raw += c));
    process.stdin.on("end", () => {
      const start = raw.search(/[[{]/);
      if (start < 0) process.exit(1);
      process.stdout.write(raw.slice(start));
    });
  '
}

fingerprint_for() {
  npx --yes expo-updates fingerprint:generate --platform "$1" 2>/dev/null \
    | extract_json 2>/dev/null \
    | node -e '
      let raw = "";
      process.stdin.on("data", c => (raw += c));
      process.stdin.on("end", () => {
        try { process.stdout.write(JSON.parse(raw).hash); } catch { process.exit(1); }
      });
    ' 2>/dev/null || true
}

count_builds() {
  local platform="$1"
  shift
  local raw count
  raw="$(npx --yes eas-cli build:list \
    --channel "$channel" \
    --platform "$platform" \
    --status finished \
    --limit 1 \
    --json \
    --non-interactive \
    "$@" 2>/dev/null)" || return 1
  count="$(printf '%s' "$raw" | extract_json 2>/dev/null | node -e '
      let raw = "";
      process.stdin.on("data", c => (raw += c));
      process.stdin.on("end", () => {
        try {
          const parsed = JSON.parse(raw);
          if (!Array.isArray(parsed)) process.exit(1);
          process.stdout.write(String(parsed.length));
        } catch { process.exit(1); }
      });
    ' 2>/dev/null)" || return 1
  [[ "$count" =~ ^[0-9]+$ ]] || return 1
  printf '%s' "$count"
}

query_failed() {
  echo "::error::$1: could not query builds on channel '$channel'."
  echo "::error::Check 'npx eas-cli whoami' and that dependencies are installed."
}

failed=0
needs_build=0

for platform in "${platforms[@]}"; do
  hash="$(fingerprint_for "$platform")"
  if [[ -z "$hash" ]]; then
    echo "::error::$platform: could not compute the project fingerprint"
    failed=1
    continue
  fi

  if ! matching="$(count_builds "$platform" --fingerprint-hash "$hash")"; then
    query_failed "$platform"
    failed=1
    continue
  fi

  if [[ "$matching" != "0" ]]; then
    echo "OK  $platform: runtime $hash is deployed on channel '$channel'"
    continue
  fi

  if ! total="$(count_builds "$platform")"; then
    query_failed "$platform"
    failed=1
    continue
  fi

  if [[ "$total" == "0" ]]; then
    echo "WARN $platform: no finished build on channel '$channel' yet; skipping (runtime $hash)"
    continue
  fi

  echo "::error::$platform: runtime $hash matches no build on channel '$channel'."
  echo "::error::This update would publish successfully and reach zero devices. Build first."
  needs_build=1
done

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
if [[ "$needs_build" -ne 0 ]]; then
  exit 3
fi
