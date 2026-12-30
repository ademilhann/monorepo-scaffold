#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source_dir="$(cd "${tests_dir}/../../.." && pwd)"
. "${tests_dir}/assert.sh"
. "${tests_dir}/paper-host.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export GIT_CONFIG_GLOBAL="${work_dir}/gitconfig" PAPER="${work_dir}/paper"
git config --global user.name test
git config --global user.email test@example.com
git config --global init.defaultBranch main

shop="${work_dir}/shop"
mkdir -p "$shop" "$PAPER"
cp -R "${source_dir}/factory" "${source_dir}/scripts" "$shop"
sed -e 's/check_wait_attempts: .*/check_wait_attempts: 2/' -e 's/check_wait_seconds: .*/check_wait_seconds: 0/' \
  "${source_dir}/factory/tests/fixture.yml" > "${shop}/factory.yml"
install_paper_host "$shop"

change() {
  mkdir -p "$(dirname "$1")"
  echo "$2" > "$1"
  git add -A
  git commit --quiet -m "$3"
}

git init --quiet --bare "${work_dir}/origin.git"
git init --quiet "${work_dir}/repo"
cd "${work_dir}/repo" || exit 1
git remote add origin "${work_dir}/origin.git"
change code/sf/sf-api/main.kt one "feat(sf-api): start"
git push --quiet origin main main:release-sf-api
change code/sf/sf-api/main.kt two "feat(sf-api): ride along (#5)"
git push --quiet origin main
export PAPER_BRANCH=feat/orders
git switch --quiet -c "$PAPER_BRANCH"
change code/sf/sf-api/main.kt three "feat(sf-api): add orders"
git push --quiet origin "$PAPER_BRANCH"
base="$(git rev-parse main)"
head="$(git rev-parse HEAD)"

export FACTORY_OUTPUT="${work_dir}/output" FACTORY_ENV="${work_dir}/env" PR_NUMBER=7

green_checks='{"statusCheckRollup": [
  {"__typename": "StatusContext", "context": "tests-passed", "state": "SUCCESS"},
  {"__typename": "StatusContext", "context": "arch-check-passed", "state": "SUCCESS"}]}'

ready_pull_request() {
  rm -rf "${PAPER:?}"
  mkdir -p "$PAPER"
  : > "$FACTORY_OUTPUT"
  : > "$FACTORY_ENV"
  : > "${PAPER}/calls"
  jq -n --arg base "$base" --arg head "$head" --arg branch "$PAPER_BRANCH" '
    {number: 7, state: "open", merged: false, body: "## Manual steps\n\nNone\n", user: {login: "sf-bot[bot]"}, merge_commit_sha: "merged-sha",
     base: {ref: "main", sha: $base, repo: {full_name: "octo/sf"}}, head: {ref: $branch, sha: $head, repo: {full_name: "octo/sf"}}}' > "${PAPER}/pull.json"
  jq -n --arg head "$head" '[{state: "APPROVED", commit_id: $head, user: {login: "octo"}}]' > "${PAPER}/reviews.json"
  echo '[{"filename": "code/sf/sf-api/main.kt"}]' > "${PAPER}/files.json"
  echo "$green_checks" > "${PAPER}/checks.json"
  echo "feat(sf-api): add orders" | tee "${PAPER}/commits.txt" > "${PAPER}/message.txt"
  echo '[]' > "${PAPER}/locks.json"
  : > "${PAPER}/recorded.txt"
}

pull_request_is() {
  jq "$1" "${PAPER}/pull.json" > "${PAPER}/new.json"
  mv "${PAPER}/new.json" "${PAPER}/pull.json"
}

gate() {
  (cd "${work_dir}/repo" && bash "${shop}/scripts/ci/gate.sh" "$@") > "${work_dir}/said" 2>&1
}

output() {
  sed -n "s/^$1=//p" "$FACTORY_OUTPUT"
}

calls() {
  grep -c -- "$1" "${PAPER}/calls"
}

said() {
  grep -c -- "$1" "${PAPER}/comments" 2> /dev/null || true
}

echo "an approved pull request with green checks"
ready_pull_request
gate decide
assert_eq "the gate lets it through" "0" "$?"
assert_eq "it is ready" "true" "$(output ready)"
assert_eq "its unit is released" "sf-api" "$(output units)"
assert_eq "as a backend" '["sf-api"]' "$(output wave1)"
assert_eq "with the level of its commits" "minor" "$(output bump)"
assert_eq "the merge commit is handed on" "merged-sha" "$(output merge-sha)"
assert_eq "exactly the approved commit is merged" "1" "$(calls "merge 7 ${head}")"
assert_eq "the merge is marked, so it does not start a second release" "1" "$(calls "^label 7 release:auto")"

echo "a pull request nobody approved"
ready_pull_request
echo '[]' > "${PAPER}/reviews.json"
gate decide
assert_eq "is no failure" "0" "$?"
assert_eq "it is not ready" "" "$(output ready)"
assert_eq "nothing is merged" "0" "$(calls merge)"

echo "an approval of an older commit"
ready_pull_request
jq '.[0].commit_id = "older"' "${PAPER}/reviews.json" > "${PAPER}/new.json" && mv "${PAPER}/new.json" "${PAPER}/reviews.json"
gate decide
assert_eq "does not count" "0" "$(calls merge)"

echo "an open manual step"
ready_pull_request
pull_request_is '.body = "## Manual steps\n\n- [ ] set the key\n"'
gate decide
assert_eq "stops the gate" "1" "$?"
assert_eq "the comment names it" "1" "$(said '^- set the key')"
assert_eq "the refusal is noted, so no second comment follows" "REFUSED=true" "$(cat "$FACTORY_ENV")"
assert_eq "nothing is merged" "0" "$(calls merge)"

echo "a head commit that skipped its tests"
ready_pull_request
echo "feat(sf-api): add orders [skip-tests]" > "${PAPER}/message.txt"
gate decide
assert_eq "waits for an approver to accept it" "1" "$(said 'no test ran')"

echo "a red check"
ready_pull_request
echo "${green_checks/SUCCESS/FAILURE}" > "${PAPER}/checks.json"
gate decide
assert_eq "stops the gate" "1" "$?"
assert_eq "the comment names it" "1" "$(said '^- tests-passed: FAILURE')"

echo "checks that never ran"
ready_pull_request
echo '{"statusCheckRollup": []}' > "${PAPER}/checks.json"
gate decide
assert_eq "are waited for in a new run" "1" "$(calls 'start_release 7 2')"
assert_eq "and nothing is merged" "0" "$(calls '^merge')"
ready_pull_request
echo '{"statusCheckRollup": []}' > "${PAPER}/checks.json"
ROUND=5 gate decide
assert_eq "but not forever" "1" "$(said 'did not finish in time')"

echo "a lock of a rolled back release"
ready_pull_request
echo '[{"number": 31, "title": "lock", "body": "<!-- release-lock: sf-api -->"}]' > "${PAPER}/locks.json"
gate decide
assert_eq "stops its unit" "1" "$(said '^- Lock: #31')"
ready_pull_request
echo '[{"number": 31, "title": "lock", "body": "<!-- release-lock: sf-api -->"}]' > "${PAPER}/locks.json"
pull_request_is '.body += "\nCloses #31\n"'
gate decide
assert_eq "but not the pull request that closes it" "1" "$(calls '^merge')"

echo "a refused pull request on the default branch"
ready_pull_request
echo "release:refused" > "${PAPER}/labels-5"
gate decide
assert_eq "does not ride along" "1" "$(said '^- #5')"

echo "a request that leaves the product code"
ready_pull_request
pull_request_is '.head.ref = "agent/request-1"'
echo '[{"filename": "scripts/ci/gate.sh"}]' > "${PAPER}/files.json"
gate decide
assert_eq "is refused" "1" "$(said '^- scripts/ci/gate.sh')"

echo "a merge that fails"
ready_pull_request
touch "${PAPER}/conflict"
gate decide
assert_eq "stops the gate" "1" "$?"
assert_eq "the mark goes again" "1" "$(calls '^unlabel 7 release:auto')"
assert_eq "nothing is handed on" "" "$(output ready)"

echo "a pull request an approver merged"
ready_pull_request
pull_request_is '.state = "closed" | .merged = true | .merged_by.login = "octo"'
git push --quiet origin "${PAPER_BRANCH}:main"
pull_request_is ".merge_commit_sha = \"${head}\""
gate decide
assert_eq "is released" "$head" "$(output merge-sha)"
assert_eq "without a second merge" "0" "$(calls '^merge')"

echo "an edited description"
ready_pull_request
gate waits
assert_eq "carries an approved release on" "" "$(output waits)"
pull_request_is '.body = "## Manual steps\n\n- [ ] set the key\n"'
gate waits
assert_eq "waits while a step is open" "true" "$(output waits)"

echo "an unexpected error"
ready_pull_request
gate broken
assert_eq "is said on the pull request" "1" "$(said 'https://paper/run')"

finish
