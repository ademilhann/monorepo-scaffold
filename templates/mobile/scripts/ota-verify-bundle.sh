#!/usr/bin/env bash
# ota-verify-bundle.sh <environment> [platform]
# `eas update` reads only the EAS environment, never eas.json or .env. This builds the bundle in that
# environment and proves that the address of the API is inside it.
# Exit 0: it is. Exit 1: it is not, or the question could not be answered.
set -euo pipefail

environment="${1:-}"
if [[ -z "$environment" ]]; then
  echo "usage: ota-verify-bundle.sh <environment> [platform]" >&2
  exit 2
fi
platform="${2:-ios}"

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ ! -d "$project_dir/node_modules" ]]; then
  echo "::error::node_modules is missing: run 'npm install' in $project_dir first."
  exit 1
fi

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
eas_out="$work_dir/eas.out"
eas_err="$work_dir/eas.err"
read_out="$work_dir/read.out"
read_err="$work_dir/read.err"
out_dir="$work_dir/export"
: >"$eas_out"
: >"$eas_err"
: >"$read_out"
: >"$read_err"

run_eas() {
  npx --yes eas-cli "$@" >"$eas_out" 2>"$eas_err"
}

dump_streams() {
  local stream
  for stream in "$@"; do
    [[ -s "$stream" ]] || continue
    sed 's/^/::error::  /' "$stream"
  done
}

dump_read() { dump_streams "$read_out" "$read_err"; }
dump_eas() { dump_streams "$eas_out" "$eas_err"; }

read_api_url() {
  local rc=0
  run_eas env:exec "$environment" \
    'printf "APP%sAPI_URL=%s\n" "_" "$EXPO_PUBLIC_API_URL"' || rc=$?
  cp "$eas_out" "$read_out"
  cp "$eas_err" "$read_err"
  [[ "$rc" -eq 0 ]] || return 1
  sed -n 's/.*APP_API_URL=//p' "$eas_out" "$eas_err" | tail -1
}

if ! api_url="$(read_api_url)"; then
  echo "::error::could not read the '$environment' environment."
  echo "::error::Check 'npx eas-cli whoami' and that the environment exists."
  dump_read
  exit 1
fi

for retry_delay in 2 5; do
  [[ -z "$api_url" ]] || break
  sleep "$retry_delay"
  api_url="$(read_api_url || true)"
done

if [[ -z "$api_url" ]]; then
  if ! run_eas env:list --environment "$environment" --format long; then
    echo "::error::EXPO_PUBLIC_API_URL resolved empty and '$environment' could not be listed."
    echo "::error::A missing variable and a failed read are indistinguishable here: not publishing."
    dump_eas
    exit 1
  fi

  visibility="$(awk '
    $1 == "Name" && $2 == "EXPO_PUBLIC_API_URL" { found = 1; next }
    found && $1 == "Visibility" { print $2; exit }
    found && $1 == "Name" { exit }
  ' "$eas_out")"

  if [[ -z "$visibility" ]]; then
    echo "::error::the '$environment' environment has no EXPO_PUBLIC_API_URL."
    echo "::error::An OTA published from it reaches devices that can call nothing."
    echo "::error::Fix: eas env:create --environment $environment --name EXPO_PUBLIC_API_URL \\"
    echo "::error::       --value <url> --visibility plaintext"
    exit 1
  fi

  if [[ "$visibility" == "SECRET" ]]; then
    echo "::error::EXPO_PUBLIC_API_URL is SECRET in '$environment'."
    echo "::error::Secrets resolve only on the EAS builder, so this read: and any OTA"
    echo "::error::bundle built off it: will always see nothing. Retrying cannot help."
    echo "::error::Fix: eas env:update --environment $environment --name EXPO_PUBLIC_API_URL \\"
    echo "::error::       --visibility plaintext"
    exit 1
  fi

  echo "::error::'$environment' lists EXPO_PUBLIC_API_URL ($visibility), but env:exec"
  echo "::error::resolved nothing for it on 3 attempts over 7s: a failed read, not a"
  echo "::error::missing variable. Adding it would duplicate the one already there."
  echo "::error::Re-run this check; what the last read attempt printed follows."
  dump_read
  exit 1
fi

mkdir -p "$out_dir"

if ! run_eas env:exec "$environment" \
  "EXPO_NO_DOTENV=1 npx expo export --platform $platform --no-bytecode --clear --output-dir $out_dir"; then
  echo "::error::the export under environment '$environment' failed: cannot verify the bundle."
  dump_eas
  exit 1
fi

bundle="$(find "$out_dir" -name '*.js' -path '*static/js*' -print -quit 2>/dev/null || true)"
if [[ -z "$bundle" ]]; then
  echo "::error::the export produced no $platform bundle: cannot verify."
  dump_eas
  exit 1
fi

if ! grep -qF -- "$api_url" "$bundle"; then
  echo "::error::'$api_url' never reached the bundle for $platform."
  echo "::error::The variable resolves in the environment but is not inlined: do not publish."
  exit 1
fi

echo "OK  $platform: bundle carries $api_url (environment '$environment')"
