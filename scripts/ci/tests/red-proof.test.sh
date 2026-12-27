#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../red-proof.sh"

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

fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT
export HOME="$fixture" GIT_CONFIG_NOSYSTEM=1
mkdir -p "$fixture/bin" "$fixture/repo"
runner_log="$fixture/runner.log"
export runner_log

cat > "$fixture/bin/mvn" <<'STUB'
#!/usr/bin/env bash
{ echo "mvn $*"; cat src/main/kotlin/Price.kt src/test/kotlin/PriceTest.kt; } >> "$runner_log"
mkdir -p target/surefire-reports
report=target/surefire-reports/TEST-PriceTest.xml
grep -q old src/main/kotlin/Price.kt && old=1 || old=0
case "${STUB_RESULT:-red}-${old}" in
  always-red-* | red-1) echo '<testsuite name="a" tests="1" errors="0" skipped="0" failures="1">' > "$report"; exit 1 ;;
  logs-an-error-*) printf '%s\n' '<testsuite name="a" tests="1" errors="0" skipped="0" failures="0">' '<system-out><error code="x"/></system-out>' > "$report" ;;
  green-* | red-0) echo '<testsuite name="a" tests="1" errors="0" skipped="0" failures="0">' > "$report" ;;
  broken-*) exit 1 ;;
esac
STUB

cat > "$fixture/bin/npx" <<'STUB'
#!/usr/bin/env bash
{ echo "npx $*"; cat src/price.ts; ls node_modules; } >> "$runner_log"
[[ "${STUB_RESULT:-red}" == "red" ]] && grep -q new src/price.ts && STUB_RESULT=green
for argument in "$@"; do
  case "$argument" in --outputFile=*) report="${argument#--outputFile=}" ;; esac
done
case "${STUB_RESULT:-red}" in
  red) echo '{"testResults":[{"status":"failed","assertionResults":[{"status":"passed"},{"status":"failed"}]}]}' > "$report"; exit 1 ;;
  green) echo '{"testResults":[{"status":"passed","assertionResults":[{"status":"passed"}]}]}' > "$report" ;;
  broken) echo '{"testResults":[{"status":"failed","assertionResults":[]}]}' > "$report"; exit 1 ;;
  crashed) exit 1 ;;
esac
STUB
chmod +x "$fixture/bin/mvn" "$fixture/bin/npx"
export PATH="$fixture/bin:$PATH"

cd "$fixture/repo" || exit 1
git init -q -b main .
git config user.email t@t
git config user.name t

api="code/ms/ms-api"
ui="code/ms/ms-ui"
mobile="code/ms/ms-mobile"

write() {
  mkdir -p "$(dirname "$1")"
  printf '%s\n' "$2" > "$1"
}

commit_all() {
  git add -A
  git commit -qm "$1"
}

write .gitignore "node_modules/"
write "$api/src/main/kotlin/Price.kt" "old price"
write "$api/src/main/resources/application.yml" "old: true"
write "$api/src/test/kotlin/PriceTest.kt" "old test"
write "$api/src/test/kotlin/Fixtures.kt" "old fixture"
for app in "$ui" "$mobile"; do
  write "$app/src/price.ts" "old price"
  write "$app/src/price.css" "old style"
  write "$app/tests/unit/price.test.ts" "old test"
  write "$app/node_modules/library" "installed"
done
write "$ui/src/common/core/translation/messages/webTranslations.ts" "old text"
write "$ui/tests/e2e/web/tests/price.spec.ts" "old browser test"
commit_all "chore(root): start"

proof_of() {
  local project="$1" result="${2:-red}"
  : > "$runner_log"
  STUB_RESULT="$result" bash "$script_under_test" run main HEAD "$project" 2> "$fixture/stderr"
}

start_branch() {
  git checkout -q -B work main
}

echo "red-proof run"

start_branch
write "$api/src/main/kotlin/Price.kt" "new price"
write "$api/src/test/kotlin/PriceTest.kt" "new test"
commit_all "fix(ms-api): round the price"
assert_eq "a maven test that fails on the old code proves the fix" "proved" "$(proof_of ms-api)"
assert_eq "the new test runs on the old product code, then on the new" "old price new test new price new test" \
  "$(grep -v '^mvn' "$runner_log" | tr '\n' ' ' | sed 's/ $//')"
assert_eq "only the changed test class runs" "2" "$(grep -c -- '-Dtest=PriceTest ' "$runner_log")"
assert_eq "a test that also fails on the new code proves nothing" "still-red" "$(proof_of ms-api always-red)"
assert_eq "an error in the log of a passing test is not a failure" "not-red" "$(proof_of ms-api logs-an-error)"
assert_eq "a maven test that passes on the old code proves nothing" "not-red" "$(proof_of ms-api green)"
assert_eq "a maven test that does not compile cannot be proven" "not-compiled" "$(proof_of ms-api broken)"
assert_eq "a project the fix does not touch needs no proof" "not-needed" "$(proof_of ms-ui)"
assert_eq "the working copy is left alone" "new price" "$(cat "$api/src/main/kotlin/Price.kt")"
assert_eq "the old copy is removed afterwards" "1" "$(git worktree list | wc -l | tr -d ' ')"

start_branch
write "$api/src/main/kotlin/Price.kt" "new price"
commit_all "fix(ms-api): round the price"
assert_eq "a fix without a test is refused" "no-test" "$(proof_of ms-api)"

start_branch
write "$api/src/main/kotlin/Price.kt" "new price"
write "$api/src/test/kotlin/Fixtures.kt" "new fixture"
commit_all "fix(ms-api): round the price"
assert_eq "a changed fixture is not a test" "no-test" "$(proof_of ms-api)"

start_branch
write "$api/src/main/kotlin/Price.kt" "new price"
git rm -q "$api/src/test/kotlin/PriceTest.kt"
commit_all "fix(ms-api): round the price"
assert_eq "a deleted test is not a test" "no-test" "$(proof_of ms-api)"

start_branch
write "$api/src/main/resources/application.yml" "old: false"
commit_all "fix(ms-api): raise the timeout"
assert_eq "a settings fix needs no proof" "not-needed" "$(proof_of ms-api)"

start_branch
write "$api/src/main/kotlin/Price.kt" "new price"
commit_all "feat(ms-api): add a price"
assert_eq "a feature needs no proof" "not-needed" "$(proof_of ms-api)"

start_branch
write "$api/src/main/kotlin/Price.kt" "new price"
commit_all "feat(ms-api): add a price"
write "$ui/src/price.css" "new style"
commit_all "fix(ms-ui-web): align the price"
assert_eq "the product code of a feature commit does not count as the fix" "not-needed" "$(proof_of ms-api)"
assert_eq "a style fix needs no proof" "not-needed" "$(proof_of ms-ui)"

start_branch
write "$api/src/main/kotlin/Price.kt" "broken price"
commit_all "refactor(ms-api): move the price"
write "$api/src/main/kotlin/Price.kt" "new price"
commit_all "fix(ms-api): correct the price"
assert_eq "a fix of what the same pr broke needs no proof" "not-needed" "$(proof_of ms-api)"

start_branch
write "$api/src/main/kotlin/Price.kt" "new price"
commit_all "fix(ms-api): round the price"
write "$api/src/main/kotlin/Price.kt" "newer price"
commit_all "refactor(ms-api): tidy the price"
assert_eq "a later refactor does not excuse the fix" "no-test" "$(proof_of ms-api)"

start_branch
write "$api/src/main/kotlin/Price.kt" "older price"
commit_all "fix(all): roll back PR #12"
assert_eq "an automatic rollback needs no proof" "not-needed" "$(proof_of ms-api)"

start_branch
write "$ui/src/common/core/translation/messages/webTranslations.ts" "new text"
commit_all "fix(ms-ui-web): correct a label"
assert_eq "a text fix needs no proof" "not-needed" "$(proof_of ms-ui)"

start_branch
write "$ui/src/price.ts" "new price"
write "$ui/tests/unit/price.test.ts" "new test"
commit_all "fix: round the price"
assert_eq "a vitest test that fails on the old code proves the fix" "proved" "$(proof_of ms-ui)"
assert_eq "vitest runs the changed file on the old code with the installed packages" \
  "vitest run old price library vitest run new price library" \
  "$(sed -E 's/^npx (vitest run) .*tests\/unit\/price\.test\.ts$/\1/' "$runner_log" | tr '\n' ' ' | sed 's/ $//')"
assert_eq "a vitest test that passes on the old code proves nothing" "not-red" "$(proof_of ms-ui green)"
assert_eq "a vitest file that cannot load cannot be proven" "not-compiled" "$(proof_of ms-ui broken)"
assert_eq "a runner that writes no report cannot prove" "not-compiled" "$(proof_of ms-ui crashed)"
assert_eq "the installed packages stay in place" "installed" "$(cat "$ui/node_modules/library")"

start_branch
write "$ui/src/price.ts" "new price"
write "$ui/tests/e2e/web/tests/price.spec.ts" "new browser test"
commit_all "fix(ms-ui-web): round the price"
assert_eq "a browser test alone is not run on the old code" "no-test" "$(proof_of ms-ui)"

start_branch
write "$mobile/src/price.ts" "new price"
write "$mobile/tests/unit/price.test.ts" "new test"
commit_all "fix(ms-mobile): round the price"
assert_eq "a jest test that fails on the old code proves the fix" "proved" "$(proof_of ms-mobile)"
assert_eq "mobile runs jest" "2" "$(grep -c '^npx jest ' "$runner_log")"
assert_eq "another project needs no proof" "not-needed" "$(proof_of ms-worker)"

start_branch
write "$api/src/main/kotlin/Price.kt" "branch price"
write "$api/src/test/kotlin/PriceTest.kt" "new test"
commit_all "fix(ms-api): round the price"
git checkout -q main
write "$api/src/main/kotlin/Price.kt" "main moved on"
commit_all "chore(ms-api): move on"
git checkout -q work
proof_of ms-api > /dev/null
assert_eq "the old code is the commit the branch left main at" "old price" "$(sed -n 2p "$runner_log")"

echo
echo "red-proof with real runners"

start_branch
mkdir -p code/ms/ms-tools/src code/ms/ms-tools/tests/unit code/ms/ms-worker/internal/price
echo "def price(): return 1" > code/ms/ms-tools/src/price.py
printf 'import unittest\nfrom src.price import price\n\nclass PriceTest(unittest.TestCase):\n    def test_price(self):\n        self.assertEqual(price(), 1)\n' > code/ms/ms-tools/tests/unit/test_price.py
printf 'module example.com/worker\n\ngo 1.21\n' > code/ms/ms-worker/go.mod
printf 'package price\n\nfunc Price() int { return 1 }\n' > code/ms/ms-worker/internal/price/price.go
printf 'package price\n\nimport "testing"\n\nfunc TestPrice(t *testing.T) {\n\tif Price() != 1 {\n\t\tt.Fatal("wrong price")\n\t}\n}\n' > code/ms/ms-worker/internal/price/price_test.go
commit_all "feat(all): add prices"
git branch -f main HEAD
start_branch
sed -i.bak 's/return 1/return 2/' code/ms/ms-tools/src/price.py code/ms/ms-worker/internal/price/price.go
sed -i.bak 's/price(), 1/price(), 2/' code/ms/ms-tools/tests/unit/test_price.py
sed -i.bak 's/!= 1/!= 2/' code/ms/ms-worker/internal/price/price_test.go
find code -name '*.bak' -delete
commit_all "fix(all): correct the price"
assert_eq "a python test proves its fix" "proved" "$(proof_of ms-tools)"
assert_eq "a go test proves its fix" "proved" "$(proof_of ms-worker)"
start_branch
echo "def price(): return 1 + 0" > code/ms/ms-tools/src/price.py
echo "# checked" >> code/ms/ms-tools/tests/unit/test_price.py
commit_all "fix(ms-tools): tidy the price"
assert_eq "a python test that passed before proves nothing" "not-red" "$(proof_of ms-tools)"

echo
echo "red-proof passes"

passes() {
  bash "$script_under_test" passes "$1" "$2"
}

assert_eq "a proven fix passes" "true" "$(passes proved false)"
assert_eq "a fix that needs no proof passes" "true" "$(passes not-needed false)"
assert_eq "a test that does not compile on the old code does not stop the pr" "true" "$(passes not-compiled false)"
assert_eq "a test that is not red stops the pr" "false" "$(passes not-red false)"
assert_eq "a fix without a test stops the pr" "false" "$(passes no-test false)"
assert_eq "the owner's box lets a fix without a test through" "true" "$(passes no-test true)"
assert_eq "the owner's box lets a test that is not red through" "true" "$(passes not-red true)"
assert_eq "a test that is red on the new code stops the pr" "false" "$(passes still-red true)"
assert_eq "an unknown verdict stops the pr" "false" "$(passes '' true)"

echo
echo "passed: $pass_count, failed: $fail_count"
[[ "$fail_count" -eq 0 ]]
