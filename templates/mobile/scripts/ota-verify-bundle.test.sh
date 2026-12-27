#!/usr/bin/env bash
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
subject="$here/ota-verify-bundle.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

pass=0
fail=0

stub_npx() {
  local env_value="$1" bundle_body="$2" env_exit="${3:-0}"
  local env_list_mode="${4:-absent}" env_stderr="${5:-}" env_value_retry="${6:-__same__}"
  local retry_from="${7:-2}" env_style="${8:-inherit}"
  mkdir -p "$tmp/bin"
  rm -f "$tmp/callcount" "$tmp/sleeps"
  cat >"$tmp/bin/sleep" <<EOF
#!/usr/bin/env bash
echo "\$1" >>"$tmp/sleeps"
EOF
  chmod +x "$tmp/bin/sleep"
  cat >"$tmp/bin/npx" <<EOF
#!/usr/bin/env bash
echo "★ eas-cli@21.4.0 is now available."
case "\$*" in
  *env:exec*printf*)
    if [ -n "$env_stderr" ]; then echo "$env_stderr" >&2; fi
    if [ $env_exit -ne 0 ]; then exit $env_exit; fi
    n=\$(cat "$tmp/callcount" 2>/dev/null || echo 0)
    n=\$((n + 1))
    echo "\$n" >"$tmp/callcount"
    if [ "\$n" -ge $retry_from ] && [ "$env_value_retry" != "__same__" ]; then
      val="$env_value_retry"
    else
      val="$env_value"
    fi
    if [ "$env_style" = prefixed ]; then
      echo 'Environment variables with visibility "Plain text" and "Sensitive" loaded from the "production" environment on EAS: EXPO_PUBLIC_API_URL.'
      echo
      echo "Running command: \${@: -1}"
      echo "[stdout] APP_API_URL=\$val"
    else
      echo "APP_API_URL=\$val"
    fi
    ;;
  *env:list*)
    case "$env_list_mode" in
      present)
        printf 'Name          EXPO_PUBLIC_API_URL\nValue         https://api.example.com\nVisibility    PUBLIC\n'
        ;;
      secret)
        printf 'Name          EXPO_PUBLIC_API_URL\nValue         *****\nVisibility    SECRET\n'
        ;;
      fail) exit 4 ;;
      *)
        printf 'Name          EXPO_PUBLIC_OTHER\nVisibility    PUBLIC\n'
        ;;
    esac
    ;;
  *env:exec*expo?export*)
    outdir="\$(printf '%s' "\$*" | sed -n 's/.*--output-dir \([^ "]*\).*/\1/p')"
    mkdir -p "\$outdir/_expo/static/js/ios"
    printf '%s' '$bundle_body' >"\$outdir/_expo/static/js/ios/entry-test.js"
    ;;
  *) exit 1 ;;
esac
EOF
  chmod +x "$tmp/bin/npx"
}

run_subject() {
  PATH="$tmp/bin:$PATH" bash "$subject" production ios 2>&1
}

check() {
  local name="$1" expected_exit="$2" expect_text="$3" output="$4" actual_exit="$5"
  if [[ "$actual_exit" == "$expected_exit" ]] && [[ "$output" == *"$expect_text"* ]]; then
    echo "PASS  $name"
    pass=$((pass + 1))
  else
    echo "FAIL  $name"
    echo "      expected exit $expected_exit containing '$expect_text'"
    echo "      got exit $actual_exit:"
    echo "$output" | sed 's/^/      | /'
    fail=$((fail + 1))
  fi
}

refute() {
  local name="$1" forbidden="$2" output="$3"
  if [[ "$output" != *"$forbidden"* ]]; then
    echo "PASS  $name"
    pass=$((pass + 1))
  else
    echo "FAIL  $name"
    echo "      output must NOT contain '$forbidden':"
    echo "$output" | sed 's/^/      | /'
    fail=$((fail + 1))
  fi
}

stub_npx "" 'var x=1' 0 absent
out="$(run_subject)"; code=$?
check "genuinely absent variable fails" 1 "no EXPO_PUBLIC_API_URL" "$out" "$code"
check "genuinely absent variable advises env:create" 1 "env:create" "$out" "$code"

stub_npx "https://api.example.com" 'baseUrl:"https://api.example.com"'
out="$(run_subject)"; code=$?
check "url present in bundle passes" 0 "OK" "$out" "$code"

stub_npx "https://api.example.com" 'baseUrl:void 0'
out="$(run_subject)"; code=$?
check "url missing from bundle fails" 1 "never reached the bundle" "$out" "$code"

stub_npx "https://api.example.com" 'baseUrl:"x"' 3
out="$(run_subject)"; code=$?
check "unresolvable environment fails" 1 "could not read" "$out" "$code"

stub_npx "" 'var x=1' 0 present
out="$(run_subject)"; code=$?
check "listed-but-unresolved reports a failed read" 1 "failed read" "$out" "$code"
refute "listed-but-unresolved never advises env:create" "env:create" "$out"

stub_npx "" 'var x=1' 0 secret
out="$(run_subject)"; code=$?
check "secret visibility is diagnosed" 1 "SECRET" "$out" "$code"
refute "secret visibility never advises env:create" "env:create" "$out"

stub_npx "" 'var x=1' 0 fail
out="$(run_subject)"; code=$?
check "unverifiable empty read fails" 1 "could not" "$out" "$code"
refute "unverifiable empty read never advises env:create" "env:create" "$out"

stub_npx "" 'baseUrl:"https://api.example.com"' 0 absent "" "https://api.example.com"
out="$(run_subject)"; code=$?
check "transient empty read recovers on retry" 0 "OK" "$out" "$code"

stub_npx "" 'var x=1' 3 absent "Entity not authorized: EnvironmentVariable"
out="$(run_subject)"; code=$?
check "eas-cli stderr is surfaced" 1 "Entity not authorized" "$out" "$code"

stub_npx "" 'var x=1' 3 absent
out="$(run_subject)"; code=$?
check "eas-cli stdout is surfaced" 1 "eas-cli@21.4.0" "$out" "$code"

stub_npx "" 'baseUrl:"https://api.example.com"' 0 absent "" "https://api.example.com"
out="$(run_subject)"; code=$?
check "a retried read waits before re-reading" 0 "OK" "$out" "$code"
if [[ -s "$tmp/sleeps" ]]; then
  echo "PASS  retry sleeps instead of hammering"; pass=$((pass + 1))
else
  echo "FAIL  retry sleeps instead of hammering"
  echo "      no sleep was recorded between the two reads"
  fail=$((fail + 1))
fi

stub_npx "" 'baseUrl:"https://api.example.com"' 0 absent "" "https://api.example.com" 3
out="$(run_subject)"; code=$?
check "a read that recovers on the third attempt passes" 0 "OK" "$out" "$code"
first="$(sed -n 1p "$tmp/sleeps" 2>/dev/null || echo 0)"
second="$(sed -n 2p "$tmp/sleeps" 2>/dev/null || echo 0)"
if [[ -n "$second" ]] && ((second > first)); then
  echo "PASS  backoff grows between attempts"; pass=$((pass + 1))
else
  echo "FAIL  backoff grows between attempts"
  echo "      expected a longer second wait, got [$first] then [$second]"
  fail=$((fail + 1))
fi

stub_npx "" 'var x=1' 0 present "GraphQL request failed: 502 Bad Gateway"
out="$(run_subject)"; code=$?
check "failed read reports what env:exec printed" 1 "502 Bad Gateway" "$out" "$code"
check "failed read still names itself a failed read" 1 "failed read" "$out" "$code"

stub_npx "https://api.example.com" 'baseUrl:"https://api.example.com"' 0 present "" __same__ 2 prefixed
out="$(run_subject)"; code=$?
check "prefixed eas-cli output still yields the url" 0 "OK" "$out" "$code"
check "prefixed output reports the real url" 0 "https://api.example.com" "$out" "$code"

stub_npx "" 'var x=1' 0 absent "" __same__ 2 prefixed
out="$(run_subject)"; code=$?
check "prefixed output with no value is still absent" 1 "no EXPO_PUBLIC_API_URL" "$out" "$code"
refute "the echoed command is never read as a value" "EXPO_PUBLIC_API_URL\" never reached" "$out"

echo
echo "passed: $pass  failed: $fail"
[[ "$fail" -eq 0 ]]
