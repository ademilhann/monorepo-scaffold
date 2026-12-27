#!/usr/bin/env bash
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
subject="$here/ota-precheck.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

pass=0
fail=0

stub_npx() {
  local build_list_body="$1"
  mkdir -p "$tmp/bin"
  cat >"$tmp/bin/npx" <<EOF
#!/usr/bin/env bash
case "\$*" in
  *fingerprint:generate*)
    echo '{"hash":"deadbeef","sources":[]}'
    ;;
  *build:list*)
$build_list_body
    ;;
  *) exit 1 ;;
esac
EOF
  chmod +x "$tmp/bin/npx"
}

run_subject() {
  PATH="$tmp/bin:$PATH" bash "$subject" production "${@:-ios}" 2>&1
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

stub_npx '    echo "Failed to resolve plugin for module \"expo-asset\"" >&2; exit 1'
out="$(run_subject)"; code=$?
check "eas-cli failure is an error, not an OK" 1 "could not query builds" "$out" "$code"

stub_npx '    echo "[{\"id\":\"abc\"}]"'
out="$(run_subject)"; code=$?
check "matching build passes" 0 "OK  ios" "$out" "$code"

stub_npx '    echo "[]"'
out="$(run_subject)"; code=$?
check "empty channel warns" 0 "WARN ios" "$out" "$code"

stub_npx '    case "$*" in
      *--fingerprint-hash*) echo "[]" ;;
      *) echo "[{\"id\":\"abc\"}]" ;;
    esac'
out="$(run_subject)"; code=$?
check "runtime mismatch asks for a store build" 3 "matches no build" "$out" "$code"

stub_npx '    case "$*" in
      *android*--fingerprint-hash*) echo "[]" ;;
      *) echo "[{\"id\":\"abc\"}]" ;;
    esac'
out="$(run_subject ios android)"; code=$?
check "one mismatched platform asks for a store build" 3 "OK  ios" "$out" "$code"

stub_npx '    echo "[{\"id\":\"abc\"}]"'
out="$(run_subject ios android)"; code=$?
check "two matching platforms pass" 0 "OK  android" "$out" "$code"

stub_npx '    case "$*" in
      *android*) exit 1 ;;
      *--fingerprint-hash*) echo "[]" ;;
      *) echo "[{\"id\":\"abc\"}]" ;;
    esac'
out="$(run_subject ios android)"; code=$?
check "a failed query beside a mismatch is an error" 1 "could not query builds" "$out" "$code"

stub_npx '    echo "not json at all"'
out="$(run_subject)"; code=$?
check "unparseable output is an error" 1 "could not query builds" "$out" "$code"

stub_npx '    echo "[{\"id\":\"abc\"}]"'
mkdir -p "$tmp/bare/scripts"
cp "$subject" "$tmp/bare/scripts/"
out="$(PATH="$tmp/bin:$PATH" bash "$tmp/bare/scripts/ota-precheck.sh" production ios 2>&1)"; code=$?
check "missing node_modules refuses to answer" 1 "node_modules is missing" "$out" "$code"

echo
echo "$pass passed, $fail failed"
[[ "$fail" -eq 0 ]]
