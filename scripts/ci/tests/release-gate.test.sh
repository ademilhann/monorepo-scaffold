#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../release-gate.sh"

RELEASE_GATE_NO_MAIN=1 . "${script_under_test}"
set +e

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

projects_of() {
  printf '%s\n' "$@" | release_units
}

echo "release_units"

assert_eq "an api source change releases ms-api" \
  "ms-api" "$(projects_of code/ms/ms-api/src/main/kotlin/com/ms/api/api/A.kt)"

assert_eq "an api manifest change releases ms-api" \
  "ms-api" "$(projects_of k8s/ms/ms-api/deployment.yml)"

assert_eq "an admin screen releases only the admin app" \
  "ms-ui-admin" "$(projects_of code/ms/ms-ui/src/ui/admin/news/NewsPage.tsx)"

assert_eq "an admin viewmodel releases only the admin app" \
  "ms-ui-admin" "$(projects_of code/ms/ms-ui/src/common/ui/viewmodel/admin/NewsViewModel.ts)"

assert_eq "a shop viewmodel releases only the web app" \
  "ms-ui-web" "$(projects_of code/ms/ms-ui/src/common/ui/viewmodel/web/CartViewModel.ts)"

assert_eq "a web e2e test releases only the web app" \
  "ms-ui-web" "$(projects_of code/ms/ms-ui/tests/e2e/web/cart.spec.ts)"

assert_eq "the platform web folder under common is not the web app" \
  "ms-ui-admin ms-ui-web" "$(projects_of code/ms/ms-ui/src/common/core/cache/web/Cache.ts)"

assert_eq "shared ui code releases every ui app" \
  "ms-ui-admin ms-ui-web" "$(projects_of code/ms/ms-ui/package.json)"

assert_eq "a ui manifest change releases that app" \
  "ms-ui-web" "$(projects_of k8s/ms/ms-ui-web/deployment.yml)"

assert_eq "api and ui changes come out api first" \
  "ms-api ms-ui-web" "$(projects_of code/ms/ms-ui/src/ui/web/Footer.tsx code/ms/ms-api/pom.xml)"

assert_eq "a mobile change releases ms-mobile" \
  "ms-mobile" "$(projects_of code/ms/ms-mobile/app/index.tsx)"

assert_eq "shared common code releases every ui app and ms-mobile" \
  "ms-ui-admin ms-ui-web ms-mobile" "$(projects_of code/ms/ms-ui/src/common/core/lang/LocalDate.ts)"

assert_eq "a mobile viewmodel releases only ms-mobile" \
  "ms-mobile" "$(projects_of code/ms/ms-ui/src/common/ui/viewmodel/mobile/statistics/StatisticsViewModel.ts)"

assert_eq "the problem report viewmodel releases the web app and ms-mobile" \
  "ms-ui-admin ms-ui-web ms-mobile" "$(projects_of code/ms/ms-ui/src/common/ui/viewmodel/problemreport/ReportProblemViewModel.ts)"

assert_eq "an admin viewmodel does not release ms-mobile" \
  "ms-ui-admin" "$(projects_of code/ms/ms-ui/src/common/ui/viewmodel/admin/NewsViewModel.ts)"

assert_eq "a web-only ui file does not release ms-mobile" \
  "ms-ui-admin ms-ui-web" "$(projects_of code/ms/ms-ui/package.json)"

assert_eq "api and mobile changes come out api first" \
  "ms-api ms-mobile" "$(projects_of code/ms/ms-mobile/app/index.tsx code/ms/ms-api/pom.xml)"

assert_eq "the shared ingress releases nothing" \
  "" "$(projects_of k8s/ms/ms-ingress.yml)"

assert_eq "docs and tooling release nothing" \
  "" "$(projects_of doc/agent-team/README.md .github/workflows/claude.yml CLAUDE.md)"

assert_eq "the same project is listed once" \
  "ms-api" "$(projects_of code/ms/ms-api/a.kt code/ms/ms-api/b.kt)"

echo
echo "bump_level"

bump_of() {
  printf '%s\n' "$@" | bump_level
}

assert_eq "fixes alone bump patch" "patch" "$(bump_of 'fix(ms-api): a' 'test(ms-api): b')"
assert_eq "any feat bumps minor" "minor" "$(bump_of 'fix(ms-api): a' 'feat(ms-ui-web): b')"
assert_eq "a breaking marker bumps major" "major" "$(bump_of 'feat(ms-api)!: change auth flow')"
assert_eq "a breaking marker without scope bumps major" "major" "$(bump_of 'refactor!: drop v1')"
assert_eq "a BREAKING CHANGE footer bumps major" "major" "$(bump_of 'fix(ms-api): a' 'BREAKING CHANGE: field removed')"
assert_eq "feat inside a description is not a feature" "patch" "$(bump_of 'fix(ms-ui-web): restore feat flag')"
assert_eq "no commits bump patch" "patch" "$(bump_of '')"

echo
echo "unticked_manual_steps"

steps_of() {
  printf '%s' "$1" | unticked_manual_steps "${2:-octo}"
}

missing_section="- [ ] The pull request body has no \`## Manual steps\` section"

assert_eq "a body without the manual steps section blocks the release" "$missing_section" "$(steps_of '## Summary
something')"

assert_eq "a renamed manual steps heading blocks the release" "$missing_section" "$(steps_of '## Things to do
- [ ] add MS_MAIL_KEY to ms-api-secret')"

assert_eq "an empty body blocks the release" "$missing_section" "$(steps_of '')"

assert_eq "a section saying None has nothing unticked" "" "$(steps_of '## Manual steps

None

## Deploy plan')"

assert_eq "a ticked box passes" "" "$(steps_of '## Manual steps
- [x] add MS_MAIL_KEY to ms-api-secret
## Deploy plan')"

assert_eq "an unticked box is reported" "- [ ] add MS_MAIL_KEY to ms-api-secret" "$(steps_of '## Manual steps
- [x] done step
- [ ] add MS_MAIL_KEY to ms-api-secret

## Deploy plan
- [ ] not a manual step')"

assert_eq "an unticked box in another section is ignored" "" "$(steps_of '## Manual steps
None
## Checklist
- [ ] Tests added')"

assert_eq "windows line endings are handled" "- [ ] set DNS" "$(steps_of $'## Manual steps\r\n- [ ] set DNS\r\n')"

assert_eq "a dependabot body without the manual steps section passes" "" "$(steps_of 'Bumps [poi](https://poi.apache.org) from 5.5.1 to 6.0.0.' 'dependabot[bot]')"

assert_eq "a dependabot body with an unticked box still blocks" "- [ ] run npx expo install --fix" "$(steps_of '## Manual steps
- [ ] run npx expo install --fix' 'dependabot[bot]')"

assert_eq "another bot without the manual steps section blocks the release" "$missing_section" "$(steps_of 'Bumps poi.' 'ms-release-bot[bot]')"

waiver_of() {
  printf '%s' "$1" | waives_red_proof
}

assert_eq "an unticked no-red-test box lets the pr check pass" "true" "$(waiver_of '## Manual steps
- [ ] [no-red-test] the fault only happens on a real device
## Deploy plan')"
assert_eq "an unticked no-red-test box still blocks the release" "- [ ] [no-red-test] the fault only happens on a real device" "$(steps_of '## Manual steps
- [ ] [no-red-test] the fault only happens on a real device
## Deploy plan')"
assert_eq "a ticked no-red-test box lets the pr check pass" "true" "$(waiver_of '## Manual steps
- [x] [no-red-test] the fault only happens on a real device')"
assert_eq "the flag without a box waives nothing" "false" "$(waiver_of '## Manual steps
[no-red-test]')"
assert_eq "a no-red-test box in another section waives nothing" "false" "$(waiver_of '## Checklist
- [x] [no-red-test]')"
assert_eq "a body without the box waives nothing" "false" "$(waiver_of '')"

skip_steps_of() {
  printf '%s' "$1" | unticked_manual_steps "${2:-octo}" true
}

skip_unacknowledged="- [ ] The head commit carries \`[skip-tests]\`, so no test ran: add \`- [x] [skip-tests]\` to this section to release it untested"

assert_eq "a head commit without the skip flag adds no step" "" "$(printf '%s' '## Manual steps
None' | unticked_manual_steps octo false)"

assert_eq "a skipped head commit blocks until it is acknowledged" "$skip_unacknowledged" "$(skip_steps_of '## Manual steps
None')"

assert_eq "an unticked skip acknowledgement still blocks" "- [ ] [skip-tests] release it untested
${skip_unacknowledged}" "$(skip_steps_of '## Manual steps
- [ ] [skip-tests] release it untested')"

assert_eq "a ticked skip acknowledgement releases" "" "$(skip_steps_of '## Manual steps
- [x] [skip-tests] release it untested')"

assert_eq "the singular alias acknowledges too" "" "$(skip_steps_of '## Manual steps
- [X] [skip-test]')"

assert_eq "an acknowledgement outside the manual steps section does not count" "$skip_unacknowledged" "$(skip_steps_of '## Manual steps
None
## Checklist
- [x] [skip-tests]')"

assert_eq "a skipped dependabot commit blocks without the section" "$skip_unacknowledged" "$(skip_steps_of 'Bumps poi.' 'dependabot[bot]')"

assert_eq "a missing section and a skipped commit are both reported" "${missing_section}
${skip_unacknowledged}" "$(skip_steps_of 'No section.')"

assert_eq "a login that only contains dependabot blocks the release" "$missing_section" "$(steps_of 'Bumps poi.' 'not-dependabot[bot]')"

echo
echo "blocking_checks"

checks_of() {
  printf '%s' "$1" | blocking_checks "Release on Approval"
}

assert_eq "all green passes" "" "$(checks_of '{"statusCheckRollup":[
  {"__typename":"CheckRun","name":"tests-passed","status":"COMPLETED","conclusion":"SUCCESS","workflowName":"PR - Checks"},
  {"__typename":"CheckRun","name":"digest","status":"COMPLETED","conclusion":"SKIPPED","workflowName":"PR - Change Digest"}]}')"

assert_eq "a failed check blocks" "arch-check-passed: FAILURE" "$(checks_of '{"statusCheckRollup":[
  {"__typename":"CheckRun","name":"arch-check-passed","status":"COMPLETED","conclusion":"FAILURE","workflowName":"PR - Checks"}]}')"

assert_eq "a running check blocks" "tests-passed: IN_PROGRESS" "$(checks_of '{"statusCheckRollup":[
  {"__typename":"CheckRun","name":"tests-passed","status":"IN_PROGRESS","conclusion":"","workflowName":"PR - Checks"}]}')"

assert_eq "this workflow's own run is ignored" "" "$(checks_of '{"statusCheckRollup":[
  {"__typename":"CheckRun","name":"gate","status":"IN_PROGRESS","conclusion":"","workflowName":"Release on Approval"}]}')"

assert_eq "the approval trigger workflow is ignored too" "" "$(checks_of '{"statusCheckRollup":[
  {"__typename":"CheckRun","name":"dispatch","status":"IN_PROGRESS","conclusion":"","workflowName":"Release on Approval - Trigger"}]}')"

assert_eq "a failed commit status blocks" "ci/legacy: FAILURE" "$(checks_of '{"statusCheckRollup":[
  {"__typename":"StatusContext","context":"ci/legacy","state":"FAILURE"}]}')"

assert_eq "no checks at all passes" "" "$(checks_of '{"statusCheckRollup":[]}')"

required_checks_of() {
  local rollup="$1"
  shift
  printf '%s' "$rollup" | blocking_checks "Release on Approval" "$@"
}

assert_eq "a required check that never ran is waited for" "tests-passed: EXPECTED" \
  "$(required_checks_of '{"statusCheckRollup":[]}' tests-passed)"

assert_eq "a required result posted as a commit status counts" "" "$(required_checks_of '{"statusCheckRollup":[
  {"__typename":"StatusContext","context":"tests-passed","state":"SUCCESS"}]}' tests-passed)"
assert_eq "a required commit status that failed blocks" "tests-passed: FAILURE" "$(required_checks_of '{"statusCheckRollup":[
  {"__typename":"StatusContext","context":"tests-passed","state":"FAILURE"}]}' tests-passed)"
assert_eq "a required check that ran green passes" "" "$(required_checks_of '{"statusCheckRollup":[
  {"__typename":"CheckRun","name":"tests-passed","status":"COMPLETED","conclusion":"SUCCESS","workflowName":"PR - Checks"}]}' tests-passed)"

assert_eq "a required check named under this workflow's prefix does not count" "tests-passed: EXPECTED" \
  "$(required_checks_of '{"statusCheckRollup":[
  {"__typename":"CheckRun","name":"tests-passed","status":"COMPLETED","conclusion":"SUCCESS","workflowName":"Release on Approval Fake"}]}' tests-passed)"

assert_eq "every missing required check is listed" "tests-passed: EXPECTED arch-check-passed: EXPECTED" \
  "$(required_checks_of '{"statusCheckRollup":[]}' tests-passed arch-check-passed | tr '\n' ' ' | sed -e 's/ $//')"

echo
echo "required_checks"

assert_eq "a code change requires the test and arch gates" "tests-passed arch-check-passed" \
  "$(printf '%s\n' code/ms/ms-api/src/main/kotlin/A.kt k8s/x.yml | required_checks)"

assert_eq "a change outside code requires no gate" "" \
  "$(printf '%s\n' k8s/ms/ms-api/deployment.yml .github/workflows/x.yml | required_checks)"

assert_eq "a path that only contains code/ deeper down requires no gate" "" \
  "$(printf '%s\n' doc/code/notes.md | required_checks)"

echo
echo "approved_head"

approval_of() {
  printf '%s' "$1" | approved_head octo "$2"
}

assert_eq "an owner approval on the head commit counts" "yes" "$(approval_of '[
  {"user":{"login":"octo"},"state":"APPROVED","commit_id":"head1"}]' head1)"

assert_eq "an approval on an older commit does not count" "no" "$(approval_of '[
  {"user":{"login":"octo"},"state":"APPROVED","commit_id":"old1"}]' head1)"

assert_eq "someone else's approval does not count" "no" "$(approval_of '[
  {"user":{"login":"ms-release-bot[bot]"},"state":"APPROVED","commit_id":"head1"}]' head1)"

assert_eq "a later request for changes withdraws the approval" "no" "$(approval_of '[
  {"user":{"login":"octo"},"state":"APPROVED","commit_id":"head1"},
  {"user":{"login":"octo"},"state":"CHANGES_REQUESTED","commit_id":"head1"}]' head1)"

assert_eq "a later plain comment keeps the approval" "yes" "$(approval_of '[
  {"user":{"login":"octo"},"state":"APPROVED","commit_id":"head1"},
  {"user":{"login":"octo"},"state":"COMMENTED","commit_id":"head1"}]' head1)"

assert_eq "a dismissed approval does not count" "no" "$(approval_of '[
  {"user":{"login":"octo"},"state":"DISMISSED","commit_id":"head1"}]' head1)"

assert_eq "no reviews means no approval" "no" "$(approval_of '[]' head1)"

echo
echo "contract migration"

contract_steps() {
  printf '%s\n' "$1" | unticked_manual_steps octo false "$2" | grep -c 'contract-migration'
}

assert_eq "an irreversible migration without the box blocks" "1" "$(contract_steps "## Manual steps" true)"
assert_eq "an unticked contract migration box blocks" "2" "$(contract_steps "## Manual steps
- [ ] [contract-migration]" true)"
assert_eq "a ticked contract migration box releases" "0" "$(contract_steps "## Manual steps
- [x] [contract-migration]" true)"
assert_eq "a box ticked outside the section does not count" "1" "$(contract_steps "## Summary
- [x] [contract-migration]
## Manual steps" true)"
assert_eq "a reversible release needs no box" "0" "$(contract_steps "## Manual steps" false)"

echo
echo "out_of_scope_paths"

request_scope() {
  printf '%s\n' "$@" | out_of_scope_paths agent/request-41
}

for path in code/ms/ms-api/src/main/kotlin/A.kt code/ms/ms-ui/src/ui/web/A.tsx \
  code/ms/ms-mobile/app/a.tsx doc/superpowers/specs/a.md; do
  assert_eq "a request may change ${path}" "" "$(request_scope "$path")"
done

for path in .github/workflows/a.yml scripts/ci/a.sh k8s/ms/api/a.yml .claude/agents/a.md \
  code/other/app/a.ts Makefile CLAUDE.md doc/agent-team/decision-rules.md \
  code/ms/ms-ui/Makefile code/ms/ms-ui/eslint.config.js code/ms/ms-ui/scripts/test-changed.mjs \
  code/ms/ms-mobile/scripts/ota-precheck.sh code/ms/ms-api/CLAUDE.md code/ms/ms-api/Dockerfile \
  code/ms/ms-ui/.npmrc code/ms/ms-api/../../../k8s/a.yml \
  code/ms/ms-api/src/test/kotlin/com/ms/api/test/arch/ArchitectureTest.kt; do
  assert_eq "a request may not change ${path}" "$path" "$(request_scope "$path")"
done

assert_eq "a branch that is not a request has no path limit" "" \
  "$(printf '%s\n' .github/workflows/a.yml | out_of_scope_paths claude/fix-login)"

echo
echo "release_authorization"

pr_json() {
  jq -n --arg state "$1" --argjson merged "$2" --arg by "$3" --arg base "$4" --arg repo "$5" '{
    state: $state, merged: $merged,
    merged_by: (if $by == "" then null else {login: $by} end),
    base: {ref: $base, repo: {full_name: "octo/monorepo"}},
    head: {sha: "head1", repo: (if $repo == "" then null else {full_name: $repo} end)}}'
}

owner_review() {
  printf '[{"user":{"login":"octo"},"state":"APPROVED","commit_id":"%s"}]' "$1"
}

authorization_of() {
  jq -n --argjson pr "$1" --argjson reviews "$2" '{pr: $pr, reviews: $reviews}' | release_authorization octo
}

same_repo="octo/monorepo"

assert_eq "an open PR approved on its head is released by approval" "approve" \
  "$(authorization_of "$(pr_json open false "" main "$same_repo")" "$(owner_review head1)")"
assert_eq "an open PR approved on an older commit is not released" "no" \
  "$(authorization_of "$(pr_json open false "" main "$same_repo")" "$(owner_review old1)")"
assert_eq "a PR the owner merged is released without an approval" "merged" \
  "$(authorization_of "$(pr_json closed true octo main "$same_repo")" '[]')"
assert_eq "a merged PR whose branch repository is gone is not released" "no" \
  "$(authorization_of "$(pr_json closed true octo main "")" '[]')"
assert_eq "a PR someone else merged is not released" "no" \
  "$(authorization_of "$(pr_json closed true "ms-release-bot[bot]" main "$same_repo")" "$(owner_review head1)")"
assert_eq "a PR closed without a merge is not released" "no" \
  "$(authorization_of "$(pr_json closed false "" main "$same_repo")" "$(owner_review head1)")"
assert_eq "a merge into another branch is not released" "no" \
  "$(authorization_of "$(pr_json closed true octo release-ms-api "$same_repo")" '[]')"
assert_eq "a fork PR is not released" "no" \
  "$(authorization_of "$(pr_json closed true octo main someone/monorepo)" '[]')"

echo
echo "unreleased_units"

fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT
cd "$fixture" || exit 1
git init -q -b main .
fixture_commit() {
  git -c user.name=test -c user.email=test@example.com commit -q --allow-empty -m "$1"
}
fixture_commit "base"
git update-ref refs/remotes/origin/release-ms-ui-web HEAD
fixture_commit "the merge"
merge_sha="$(git rev-parse HEAD)"
git update-ref refs/remotes/origin/release-ms-api HEAD

assert_eq "a project whose release branch holds the merge is dropped" "ms-ui-web" \
  "$(echo "ms-api ms-ui-web" | unreleased_units "$merge_sha")"
assert_eq "a project with no release branch yet is kept" "ms-mobile" \
  "$(echo "ms-mobile" | unreleased_units "$merge_sha")"
assert_eq "nothing is left once every release branch holds the merge" "" \
  "$(echo "ms-api" | unreleased_units "$merge_sha")"

echo
echo "riding_pull_requests"

change() {
  mkdir -p "$(dirname "$1")"
  echo "$2" >> "$1"
  git add -A
  fixture_commit "$2"
}
git update-ref refs/remotes/origin/release-ms-api HEAD
change code/ms/ms-api/src/a.kt "feat(ms-api): one (#41)"
change code/ms/ms-mobile/x.ts "feat(ms-mobile): other project (#42)"
change code/ms/ms-api/src/b.kt "Merge pull request #43 from a/b"
change code/ms/ms-api/src/c.kt "fix(ms-api): pushed without a pull request"
change code/ms/ms-api/src/a.kt "fix(ms-api): again (#41)"
assert_eq "unreleased pull requests of the same app are named once" "41
43" "$(echo "ms-api" | riding_pull_requests HEAD)"
assert_eq "nothing rides along with a released commit" "" \
  "$(echo "ms-api" | riding_pull_requests refs/remotes/origin/release-ms-api)"
assert_eq "a project with no release branch yet has no history to judge" "" \
  "$(echo "ms-mobile" | riding_pull_requests HEAD)"

echo
echo "passed: ${pass_count}  failed: ${fail_count}"
[ "$fail_count" -eq 0 ]
