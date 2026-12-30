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
[[ -n "${SHIM_CHALLENGE+set}" ]] && grep -q "^You are the challenger" "${SHIM_DIR}/seen-$$" && SHIM_ANSWER="$SHIM_CHALLENGE"
[[ "$SHIM_ANSWER" == "silence" ]] && exit 1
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
cat > "${work_dir}/bin/gemini" <<'SHIM'
#!/usr/bin/env bash
cat > /dev/null
jq -n --arg answer "$SHIM_ANSWER" '{response: $answer}'
echo "trusted=${GEMINI_CLI_TRUST_WORKSPACE:-} $* base=${GOOGLE_GEMINI_BASE_URL:-} key=${GEMINI_API_KEY:-}" >> "${SHIM_DIR}/gemini-calls"
SHIM
chmod +x "${work_dir}"/bin/*
export PATH="${work_dir}/bin:${PATH}" SHIM_DIR="$work_dir"

git init --quiet -b main "${work_dir}/repo"
cd "${work_dir}/repo" || exit 1
git commit --quiet --allow-empty -m "feat: start"
mkdir -p code/sf/sf-api code/sf/sf-worker doc
echo a > code/sf/sf-api/a.kt
echo b > code/sf/sf-worker/b.go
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
assert_has "the agent sees the change" "code/sf/sf-api/a.kt" "$(cat "${work_dir}"/seen-*)"
assert_eq "a docs change needs no digest" "" "$(digest HEAD~1 HEAD)"
assert_eq "a failing agent never fails the check" "0" "$(SHIM_FAIL=1 digest HEAD~2 HEAD > /dev/null; echo $?)"
assert_has "codex writes the digest too" "Orders can be placed" "$(AGENT_RUNNER=codex digest HEAD~2 HEAD)"
assert_has "cursor writes the digest too" "Orders can be placed" "$(AGENT_RUNNER=cursor digest HEAD~2 HEAD)"
assert_has "gemini writes the digest too" "Orders can be placed" "$(AGENT_RUNNER=gemini digest HEAD~2 HEAD)"
assert_has "gemini may only read for it" "--approval-mode default --allowed-mcp-server-names=none --policy" "$(cat "${work_dir}/gemini-calls")"

echo "security"
security() {
  bash "${tests_dir}/../security.sh" "$1" 2> /dev/null
}
rm -f "${work_dir}"/seen-*
export SHIM_ANSWER="[Major] code/sf/sf-api/a.kt:1: anybody reads any order: check the owner"
assert_has "the security agent reports what it found" "anybody reads any order" "$(security HEAD~2...HEAD)"
assert_has "with its own instructions" "the way an attacker" "$(cat "${work_dir}"/seen-*)"
assert_has "and the change" "code/sf/sf-api/a.kt" "$(cat "${work_dir}"/seen-*)"
assert_eq "a docs change needs no security review" "" "$(security HEAD~1...HEAD)"
assert_eq "a failing agent never fails the check" "0" "$(SHIM_FAIL=1 security HEAD~2...HEAD > /dev/null; echo $?)"

echo "a role in a session of its own"
sed 's|^agents: {|agents: { roles: { security: { tool: codex }, reviewer: { enabled: false } },|' "$FACTORY_FILE" > "${work_dir}/roles.yml"
role() {
  FACTORY_FILE="${work_dir}/roles.yml" bash "${tests_dir}/../role.sh" "$@" 2>&1
}
rm -f "${work_dir}"/seen-*
assert_has "the role answers with the tool it was given" "anybody reads" "$(role security <<< "look at the branch")"
assert_eq "and claude is not asked" "" "$(find "$work_dir" -name "seen-*")"
assert_has "a role that is turned off does not answer" 'no agent "sf-api-reviewer"' "$(role sf-api-reviewer < /dev/null)"
assert_eq "and the review leaves it out" "" "$(FACTORY_FILE="${work_dir}/roles.yml" bash "${tests_dir}/../review.sh" range HEAD~2..HEAD 2> /dev/null | grep '^## sf-')"

echo "review"
review() {
  bash "${tests_dir}/../review.sh" range "$1" 2> /dev/null
}
export SHIM_ANSWER=$'Looks right.\nVERDICT: PASS'
report="$(review HEAD~2..HEAD)"
assert_eq "a clean change passes" "0" "$?"
assert_has "each touched project is reviewed" "## sf-api" "$report"
assert_has "by itself" "## sf-worker" "$report"
SHIM_ANSWER=$'It loses orders.\nVERDICT: BLOCK' review HEAD~2..HEAD > /dev/null
assert_eq "a confirmed defect blocks the push" "1" "$?"
SHIM_ANSWER="VERDICT: BLOCK is what I would say, but no." review HEAD~2..HEAD > /dev/null
assert_eq "a verdict inside a sentence does not count" "0" "$?"
SHIM_FAIL=1 review HEAD~2..HEAD > /dev/null
assert_eq "a reviewer without an answer blocks nothing" "0" "$?"
SHIM_SLEEP=20 REVIEW_TIMEOUT=1 review HEAD~2..HEAD > /dev/null
assert_eq "a reviewer that hangs is stopped" "0" "$?"
challenged() {
  FACTORY_FILE="${2:-$FACTORY_FILE}" SHIM_ANSWER=$'It loses orders.\nVERDICT: BLOCK' SHIM_CHALLENGE="$1" review HEAD~2..HEAD
}
rm -f "${work_dir}"/seen-*
report="$(challenged $'[refuted] it loses orders: a.kt:1 keeps them\nVERDICT: REFUTED')"
assert_eq "a finding that is proven wrong does not block" "0" "$?"
assert_has "and both sides are shown" "a.kt:1 keeps them" "$report"
assert_has "the challenger gets the finding" "It loses orders." "$(grep -h -A40 "^FINDINGS" "${work_dir}"/seen-*)"
for answer in $'[open] it loses orders: could not run it\nVERDICT: STANDS' "VERDICT: REFUTED, or so it seems" silence; do
  challenged "$answer" > /dev/null
  assert_eq "without proof it stands: ${answer%%$'\n'*}" "1" "$?"
done
sed 's|^agents: {|agents: { roles: { challenger: { enabled: false } },|' "$FACTORY_FILE" > "${work_dir}/alone.yml"
challenged "VERDICT: REFUTED" "${work_dir}/alone.yml" > /dev/null
assert_eq "without a challenger the reviewer decides" "1" "$?"
review HEAD~1..HEAD > /dev/null
assert_eq "a docs change is not reviewed" "0" "$?"
echo "refs/heads/x $(git rev-parse HEAD) refs/heads/x $(git rev-parse HEAD~2)" \
  | SHIM_ANSWER="VERDICT: BLOCK" bash "${tests_dir}/../review.sh" pre-push > /dev/null 2>&1
assert_eq "the push hook reviews what is pushed" "1" "$?"

echo "own model server"
sed 's|ci_runner: claude,|ci_runner: claude, servers: { lab: { provider: ollama, address: "http://models.example:11434/", context: 65536 } }, jobs: { default: { server: lab, model: "qwen3-coder" }, explain: { tool: claude } },|' \
  "$FACTORY_FILE" > "${work_dir}/own.yml"
sed 's|ci_runner: claude,|ci_runner: codex,|' "${work_dir}/own.yml" > "${work_dir}/own-codex.yml"
for command in claude codex; do
  cat > "${work_dir}/bin/${command}" <<'SHIM'
#!/usr/bin/env bash
cat > /dev/null
echo "address=${ANTHROPIC_BASE_URL:-} key=${ANTHROPIC_AUTH_TOKEN:-} plan=${CLAUDE_CODE_OAUTH_TOKEN:-} own=${MODEL_API_KEY:-} window=${CLAUDE_CODE_MAX_CONTEXT_TOKENS:-} $*" >&2
SHIM
done
work() {
  echo "do it" | env -u FACTORY_JSON -u ANTHROPIC_BASE_URL -u ANTHROPIC_AUTH_TOKEN FACTORY_FILE="$1" CLAUDE_CODE_OAUTH_TOKEN=plan "${@:3}" bash "${tests_dir}/../work.sh" "$2" /tmp/out 9 2>&1
}
seen="$(work "${work_dir}/own.yml" repair)"
assert_has "claude talks to the own server" "address=http://models.example:11434 key=ollama plan= " "$seen"
assert_has "with the model of factory.yml" "--model qwen3-coder" "$seen"
assert_has "and its context window" "window=65536" "$seen"
assert_has "a repair may not push" "Bash(git push:*)" "$seen"
assert_has "a key in front of the server is used" "key=mine" "$(work "${work_dir}/own.yml" repair MODEL_API_KEY=mine)"
seen="$(work "${work_dir}/own-codex.yml" analyse)"
assert_has "codex talks to the own server" 'base_url="http://models.example:11434/v1"' "$seen"
assert_has "codex knows the window too" "model_context_window=65536" "$seen"
assert_has "and stays in its sandbox" "--sandbox workspace-write" "$seen"
assert_has "another agent keeps its own model" "address= key= plan=plan" "$(work "${work_dir}/own-codex.yml" repair AGENT_RUNNER=claude)"
assert_has "a job may keep the models of the tool" "address= key= plan=plan" "$(work "${work_dir}/own.yml" analyse AGENT_JOB=explain)"
assert_has "without a model server nothing changes" "address= key= plan=plan" "$(work "$FACTORY_FILE" develop)"

echo "gemini"
gemini_call() {
  : > "${work_dir}/gemini-calls"
  work "$FACTORY_FILE" "$1" AGENT_RUNNER=gemini > /dev/null
  cat "${work_dir}/gemini-calls"
}
for access in analyse repair; do
  assert_has "${access} edits files and asks before the rest" "trusted=true --approval-mode auto_edit" "$(gemini_call "$access")"
done
assert_has "develop runs without a question" "--approval-mode yolo" "$(gemini_call develop)"
for access in analyse repair develop; do
  policy="$(gemini_call "$access" | grep -o '/[^ ]*\.toml')"
  assert_has "${access} has rules of its own" "/${access}.toml" "$policy"
  assert_eq "that exist" "yes" "$([[ -f "$policy" ]] && echo yes)"
done
assert_has "the output folder is open to it" "--include-directories /tmp/out" "$(gemini_call repair)"

echo "gemini on an own model server"
sed 's|ci_runner: claude,|ci_runner: gemini,|' "${work_dir}/own.yml" > "${work_dir}/own-gemini.yml"
: > "${work_dir}/gemini-calls"
work "${work_dir}/own-gemini.yml" repair GEMINI_API_KEY=plan > /dev/null
called="$(cat "${work_dir}/gemini-calls")"
bridge="$(grep -o 'http://127.0.0.1:[0-9]*' <<< "$called")"
assert_has "it asks the bridge on this machine" "base=http://127.0.0.1:" "$called"
assert_has "for the model of factory.yml" "--model qwen3-coder" "$called"
assert_has "and keeps the key of the plan to itself" "key=own-server" "$called"
assert_eq "the bridge is gone afterwards" "gone" "$(curl --noproxy 127.0.0.1 -s --max-time 2 "$bridge" > /dev/null || echo gone)"

finish
