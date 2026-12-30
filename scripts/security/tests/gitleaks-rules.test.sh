#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
config="${tests_dir}/../gitleaks.toml"

pass_count=0
fail_count=0

assert_eq() {
  local desc="$1" expected="$2" actual="$3"
  if [[ "$expected" == "$actual" ]]; then
    pass_count=$((pass_count + 1))
    echo "  ok   $desc"
  else
    fail_count=$((fail_count + 1))
    echo "  FAIL $desc"
    echo "         expected: [$expected]"
    echo "         actual:   [$actual]"
  fi
}

if ! command -v gitleaks >/dev/null 2>&1; then
  echo "gitleaks is not installed: brew install gitleaks" >&2
  exit 2
fi

fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT

random_chars() {
  local alphabet="$1" length="$2"
  LC_ALL=C tr -dc "$alphabet" </dev/urandom | head -c "$length"
}

distinct_chars() {
  local alphabet="$1" length="$2"
  LC_ALL=C tr -dc "$alphabet" </dev/urandom | fold -w1 \
    | awk -v wanted="$length" '!seen[$0]++ { printf "%s", $0; if (++kept == wanted) exit }'
}

fake_key="DO$(distinct_chars 'A-Z0-9' 18)"
fake_secret="$(random_chars 'A-Za-z0-9+/' 42)$(random_chars 'A-Za-z0-9' 1)"

rules_found_in() {
  local file="$1" report="${fixture}/report.json"
  rm -f "$report"
  gitleaks dir "$file" --config "$config" --no-banner --log-level error \
    --report-format json --report-path "$report" >/dev/null 2>&1
  jq -r '[.[].RuleID | select(startswith("digitalocean-spaces-"))] | unique | join(",")' "$report"
}

mkdir -p "${fixture}/leak"
cat > "${fixture}/leak/export.py" <<EOF
"""
Example:
    python export.py \\
      --spaces-endpoint https://fra1.digitaloceanspaces.com \\
      --spaces-key ${fake_key} \\
      --spaces-secret ${fake_secret}
"""
EOF
assert_eq "a spaces key and secret in a usage example are both caught" \
  "digitalocean-spaces-access-key,digitalocean-spaces-secret-key" \
  "$(rules_found_in "${fixture}/leak")"

mkdir -p "${fixture}/batch"
cat > "${fixture}/batch/run_export.bat" <<EOF
set "SPACES_KEY=${fake_key}"
set "SPACES_SECRET=${fake_secret}"
EOF
assert_eq "a spaces key and secret set as batch variables are both caught" \
  "digitalocean-spaces-access-key,digitalocean-spaces-secret-key" \
  "$(rules_found_in "${fixture}/batch")"

mkdir -p "${fixture}/placeholder"
cat > "${fixture}/placeholder/export.py" <<'EOF'
"""
      --spaces-key <SPACES_KEY> \
      --spaces-secret <SPACES_SECRET>
"""
EOF
assert_eq "placeholders are not reported" "" "$(rules_found_in "${fixture}/placeholder")"

mkdir -p "${fixture}/word"
echo 'const DOCUMENTATIONSECTIONS = "x"' > "${fixture}/word/constants.ts"
assert_eq "an upper-case identifier starting with DO is not a key" "" "$(rules_found_in "${fixture}/word")"

packs="$(cd "$(dirname "$config")/../.." && pwd)/factory/plugins/packs"
assert_eq "the skill packs of the factory pass the scan of a pull request" "" \
  "$(gitleaks dir "$packs" --config "$config" --no-banner --log-level error --redact -v 2>&1 | grep File: || true)"

mkdir -p "${fixture}/gotest" "${fixture}/gocode"
echo "const spacesKey = \"${fake_key}\"" > "${fixture}/gotest/store_test.go"
echo "const spacesKey = \"${fake_key}\"" > "${fixture}/gocode/store.go"
assert_eq "a go test file is exempt like the other test trees" "" "$(rules_found_in "${fixture}/gotest")"
assert_eq "a go source file next to it is still scanned" \
  "digitalocean-spaces-access-key" \
  "$(rules_found_in "${fixture}/gocode")"

echo
echo "${pass_count} passed, ${fail_count} failed"
[ "$fail_count" -eq 0 ]
