#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/../../ci/tests/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
mkdir -p "${work_dir}/.agents/skills/using-superpowers"
printf 'Say "hello"\nfirst.\n' > "${work_dir}/.agents/skills/using-superpowers/SKILL.md"
sed 's|skill_packs: .*]|skill_packs: []|' "$FACTORY_FILE" > "${work_dir}/none.yml"
FACTORY_JSON="$(node "${tests_dir}/../../../factory/bin/config.mjs")"
NO_PACK_JSON="$(FACTORY_FILE="${work_dir}/none.yml" node "${tests_dir}/../../../factory/bin/config.mjs")"
export FACTORY_JSON FACTORY_ROOT="$work_dir"
unset CI AGENT_UNATTENDED

start_skill() {
  bash "${tests_dir}/../start-skill.sh" "$@"
}

echo "start-skill.sh"
text="$(start_skill .agents/skills | jq -r 'select(.hookSpecificOutput.hookEventName == "SessionStart") | .hookSpecificOutput.additionalContext')"
assert_has "a session starts with the first skill of the pack" $'Say "hello"\nfirst.' "$text"
assert_has "and knows where the others are" ".agents/skills" "$text"
assert_has "cursor gets its own shape" 'Say "hello"' "$(start_skill .agents/skills --flat | jq -r .additional_context)"
assert_eq "in CI nobody can answer it" "{}" "$(CI=true start_skill .agents/skills)"
assert_eq "nor in a review from the terminal" "{}" "$(AGENT_UNATTENDED=1 start_skill .agents/skills)"
assert_eq "without a pack there is nothing to say" "{}" "$(FACTORY_JSON="$NO_PACK_JSON" start_skill .agents/skills)"
assert_eq "a missing file stops no session" "{}" "$(start_skill .missing/skills)"

finish
