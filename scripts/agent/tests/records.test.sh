#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${tests_dir}/../../ci/tests/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export GIT_CONFIG_GLOBAL="${work_dir}/gitconfig"
git config --global user.name test
git config --global user.email test@example.com
sed -e 's|ci_runner: claude,|ci_runner: claude, monthly_usd: 5, prices: { gpt-x: { input: 2, cached: 1, output: 10 } }, jobs: { default: { max_usd: 3 }, digest: { max_usd: 0.5 }, explain: { tool: codex, model: gpt-x }, retro: { tool: codex }, repair: { hard_model: claude-strong } },|' \
  -e 's|^    max_turns: 50|    max_turns: 50\n    records: true|' "${tests_dir}/../../../factory/tests/fixture.yml" > "${work_dir}/factory.yml"
export FACTORY_FILE="${work_dir}/factory.yml" RUNNER_TEMP="${work_dir}/temp" RECORD_PAUSE=0
unset GITHUB_EVENT_PATH FACTORY_JSON AGENT_RECORDS AGENT_RUNNER AGENT_JOB AGENT_LEVEL
mkdir -p "${work_dir}/bin" "$RUNNER_TEMP"
cat > "${work_dir}/bin/claude" <<'SHIM'
#!/usr/bin/env bash
cat > /dev/null
echo "$*" >> "${SHIM_DIR}/claude-calls"
[[ -z "${SHIM_SLEEP:-}" ]] || exec sleep "$SHIM_SLEEP"
jq -nc --arg subtype "${SHIM_SUBTYPE:-success}" '{type: "result", subtype: $subtype, is_error: ($subtype != "success"), result: "hello", num_turns: 4, total_cost_usd: 1.25,
  usage: {input_tokens: 100, cache_read_input_tokens: 900, output_tokens: 50}}'
[[ "${SHIM_SUBTYPE:-success}" == "success" ]]
SHIM
cat > "${work_dir}/bin/codex" <<'SHIM'
#!/usr/bin/env bash
cat > /dev/null
echo '{"type":"thread.started","thread_id":"x"}'
echo '{"type":"turn.completed","usage":{"input_tokens":1000000,"cached_input_tokens":500000,"output_tokens":100000}}'
while [[ $# -gt 0 ]]; do
  [[ "$1" == "--output-last-message" ]] && echo "hello from codex" > "$2"
  shift
done
SHIM
chmod +x "${work_dir}"/bin/*
export PATH="${work_dir}/bin:${PATH}" SHIM_DIR="$work_dir"
git init --quiet --bare "${work_dir}/origin.git"
git init --quiet -b main "${work_dir}/repo"
cd "${work_dir}/repo" || exit 1
git commit --quiet --allow-empty -m "feat: start"
git remote add origin "${work_dir}/origin.git"
git push --quiet origin main

records="${RUNNER_TEMP}/agent-records"
work() {
  echo "a secret prompt" | env "${@:2}" bash "${tests_dir}/../work.sh" "$1" "" 9 2>&1
}
field() {
  tail -1 "${records}/$1.jsonl" | jq -c "$2"
}

echo "what a run leaves"
assert_eq "the answer is shown, not the report around it" "hello" "$(work repair AGENT_JOB=repair PR_NUMBER=7)"
assert_eq "who worked on what" '["repair","claude","claude-opus-5-6","normal","repair",7]' "$(field repair '[.job, .tool, .model, .level, .access, .number]')"
assert_eq "how it went" '["done",4,1.25,"tool"]' "$(field repair '[.outcome, .turns, .usd, .usd_from]')"
assert_eq "what it used" '{"input":1000,"cached":900,"output":50}' "$(field repair .tokens)"
assert_lacks "the prompt is not in it" "secret prompt" "$(cat "${records}/repair.jsonl")"
echo '{"issue": {"number": 9}}' > "${work_dir}/event.json"
work repair AGENT_JOB=repair AGENT_LEVEL=hard GITHUB_EVENT_PATH="${work_dir}/event.json" > /dev/null
assert_eq "hard work goes to the stronger model" '["claude-strong","hard",9]' "$(field repair '[.model, .level, .number]')"
assert_eq "another job has another tool" "hello from codex" "$(work analyse AGENT_JOB=explain)"
assert_eq "whose cost comes from the prices in factory.yml" '["codex","gpt-x",2.5,"prices"]' "$(field explain '[.tool, .model, .usd, .usd_from]')"
work analyse AGENT_JOB=retro > /dev/null
assert_eq "without a price the cost is unknown, not zero" '[null,null]' "$(field retro '[.usd, .usd_from]')"

echo "the limit of one run"
assert_has "claude is told to stop at it" "--max-budget-usd 3" "$(cat "${work_dir}/claude-calls")"
work develop AGENT_JOB=implement SHIM_SUBTYPE=error_max_budget_usd > /dev/null
assert_eq "a run that reached it fails" "1" "$?"
assert_eq "and says why" '["budget",1.25]' "$(field implement '[.outcome, .usd]')"
ask() {
  echo "say it" | env AGENT_JOB=digest "$@" bash -c ". '${tests_dir}/../../lib/config.sh'; . '${tests_dir}/../run.sh'; ask_agent 1" 2>&1
}
assert_eq "a question is recorded too" "hello" "$(ask)"
assert_eq "easy work goes to the lighter model" '["claude-haiku-5-5","ask"]' "$(field digest '[.model, .access]')"
assert_has "with its own limit" "--max-budget-usd 0.5" "$(tail -1 "${work_dir}/claude-calls")"
ask SHIM_SLEEP=9 > /dev/null
assert_eq "a run that hangs is a timeout" '"timeout"' "$(field digest .outcome)"

echo "a run by an action"
job() {
  env GITHUB_OUTPUT="${work_dir}/outputs" AGENT_JOB=repair AGENT_LEVEL=hard bash "${tests_dir}/../job.sh" "$@"
}
job start repair
assert_has "the action learns the tool" "way=claude" "$(cat "${work_dir}/outputs")"
assert_has "and the model" "model=claude-strong" "$(cat "${work_dir}/outputs")"
assert_has "and the limit" "max_usd=3" "$(cat "${work_dir}/outputs")"
echo '[{"type":"system"},{"type":"result","subtype":"success","num_turns":2,"total_cost_usd":0.4,"usage":{"input_tokens":5,"output_tokens":6}}]' > "${work_dir}/execution.json"
job finish success "${work_dir}/execution.json"
assert_eq "its report is read the same way" '["done",0.4,2,"claude-strong","hard"]' "$(field repair '[.outcome, .usd, .turns, .model, .level]')"
job finish failure ""
assert_eq "a run without a report is still recorded" '["failed",null]' "$(field repair '[.outcome, .usd]')"

echo "keeping them"
keep() {
  RECORD_URL="https://ci.example/runs/1" bash "${tests_dir}/../records.sh" keep "$records" "$1" 2>&1
}
show() {
  bash "${tests_dir}/../records.sh" show 2>&1
}
month="$(date -u +%Y-%m)"
total() {
  git --git-dir="${work_dir}/origin.git" show "agent-runs:totals/${month}.json" | jq -c "$1"
}
assert_has "before the first run there is nothing to show" "no records yet" "$(show)"
echo 'not json' > "${records}/evil.jsonl"
echo '{"job":"x$(id)`<script>","model":"m","usd":-5,"seconds":"long","outcome":"done","extra":"payload","tokens":[1]}' >> "${records}/evil.jsonl"
keep 11
assert_eq "every run is counted" "10" "$(total .runs)"
assert_eq "with what it cost" "true" "$(total '.usd == 1.25 * 4 + 2.5 + 0.4')"
assert_eq "and how many costs are unknown" "4" "$(total .without_cost)"
evil="$(git --git-dir="${work_dir}/origin.git" show "agent-runs:runs/${month}/11-evil-2.json")"
assert_eq "only known fields with plain values are taken over" '["xidscript",null,null,null,null]' "$(jq -c '[.job, .usd, .seconds, .tokens, .extra]' <<< "$evil")"
assert_eq "the link comes from the pipeline" '"https://ci.example/runs/1"' "$(jq -c .run <<< "$evil")"
keep 11
assert_eq "keeping them twice counts them once" "10" "$(total .runs)"
assert_eq "the branch shares nothing with the code" "1" "$(git --git-dir="${work_dir}/origin.git" log --format=%s agent-runs -- | wc -l | tr -d ' ')"
rm -rf "$records" && mkdir -p "$records" && echo '{"job":"digest","usd":0.1,"outcome":"done"}' > "${records}/digest.jsonl"
for number in 21 22 23; do keep "$number" & done
wait
assert_eq "runs that end together are all kept" "13" "$(total .runs)"
assert_has "a table sums them up" "claude-strong" "$(show)"
assert_has "with the money of the month" "13 runs, \$8.2 of \$5" "$(show)"
assert_eq "the work tree stays as it was" "" "$(git status --porcelain)"

echo "the limit of a month"
assert_has "a new run is refused" "used up agents.monthly_usd" "$(work repair AGENT_JOB=repair)"
assert_eq "and the refusal is recorded" '["refused",0]' "$(field repair '[.outcome, .usd]')"
job start repair > /dev/null
assert_eq "the action is refused too" "1" "$?"
assert_eq "on a machine nothing is refused or recorded" "hello" "$(work repair AGENT_JOB=repair RUNNER_TEMP=)"

finish
