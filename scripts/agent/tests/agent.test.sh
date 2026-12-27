#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/../../ci/tests/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export GIT_CONFIG_GLOBAL="${work_dir}/gitconfig"
git config --global user.name test
git config --global user.email test@example.com
mkdir -p "${work_dir}/bin"
cat > "${work_dir}/bin/claude" <<'SHIM'
#!/usr/bin/env bash
cat > "${SHIM_DIR}/seen-$$"
[[ -n "${SHIM_SLEEP:-}" ]] && exec sleep "$SHIM_SLEEP"
[[ -n "${SHIM_FAIL:-}" ]] && exit 1
jq -n --arg result "$SHIM_ANSWER" '{is_error: false, result: $result}'
SHIM
cat > "${work_dir}/bin/codex" <<'SHIM'
#!/usr/bin/env bash
while [[ $# -gt 0 ]]; do
  [[ "$1" == "--output-last-message" ]] && echo "$SHIM_ANSWER" > "$2"
  shift
done
SHIM
cat > "${work_dir}/bin/agent" <<'SHIM'
#!/usr/bin/env bash
echo "$SHIM_ANSWER"
SHIM
chmod +x "${work_dir}"/bin/*
export PATH="${work_dir}/bin:${PATH}" SHIM_DIR="$work_dir"

git init --quiet -b main "${work_dir}/repo"
cd "${work_dir}/repo" || exit 1
git commit --quiet --allow-empty -m "feat: start"
mkdir -p code/ms/ms-api code/ms/ms-worker doc
echo a > code/ms/ms-api/a.kt
echo b > code/ms/ms-worker/b.go
git add -A && git commit --quiet -m "feat(all): add orders"
echo c > doc/c.md
git add -A && git commit --quiet -m "docs(all): explain"

echo "digest"
digest() {
  bash "${tests_dir}/../digest.sh" "$1" "$2" 2> /dev/null
}
export SHIM_ANSWER=$'Sure, here it is.\n## What this PR does\n\n- Orders can be placed'
written="$(digest HEAD~2 HEAD)"
assert_has "the digest carries its marker" "<!-- pr-digest -->" "$written"
assert_has "the digest is written" "- Orders can be placed" "$written"
assert_lacks "small talk before the heading is dropped" "Sure" "$written"
assert_has "the agent sees the change" "code/ms/ms-api/a.kt" "$(cat "${work_dir}"/seen-*)"
assert_eq "a docs change needs no digest" "" "$(digest HEAD~1 HEAD)"
assert_eq "a failing agent never fails the check" "0" "$(SHIM_FAIL=1 digest HEAD~2 HEAD > /dev/null; echo $?)"
assert_has "codex writes the digest too" "Orders can be placed" "$(AGENT_RUNNER=codex digest HEAD~2 HEAD)"
assert_has "cursor writes the digest too" "Orders can be placed" "$(AGENT_RUNNER=cursor digest HEAD~2 HEAD)"

echo "review"
review() {
  bash "${tests_dir}/../review.sh" range "$1" 2> /dev/null
}
export SHIM_ANSWER=$'Looks right.\nVERDICT: PASS'
report="$(review HEAD~2..HEAD)"
assert_eq "a clean change passes" "0" "$?"
assert_has "each touched project is reviewed" "## ms-api" "$report"
assert_has "by itself" "## ms-worker" "$report"
SHIM_ANSWER=$'It loses orders.\nVERDICT: BLOCK' review HEAD~2..HEAD > /dev/null
assert_eq "a confirmed defect blocks the push" "1" "$?"
SHIM_ANSWER="VERDICT: BLOCK is what I would say, but no." review HEAD~2..HEAD > /dev/null
assert_eq "a verdict inside a sentence does not count" "0" "$?"
SHIM_FAIL=1 review HEAD~2..HEAD > /dev/null
assert_eq "a reviewer without an answer blocks nothing" "0" "$?"
SHIM_SLEEP=20 REVIEW_TIMEOUT=1 review HEAD~2..HEAD > /dev/null
assert_eq "a reviewer that hangs is stopped" "0" "$?"
review HEAD~1..HEAD > /dev/null
assert_eq "a docs change is not reviewed" "0" "$?"
echo "refs/heads/x $(git rev-parse HEAD) refs/heads/x $(git rev-parse HEAD~2)" \
  | SHIM_ANSWER="VERDICT: BLOCK" bash "${tests_dir}/../review.sh" pre-push > /dev/null 2>&1
assert_eq "the push hook reviews what is pushed" "1" "$?"

finish
