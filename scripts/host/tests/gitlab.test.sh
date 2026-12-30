#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source_dir="$(cd "${tests_dir}/../../.." && pwd)"
. "${source_dir}/scripts/ci/tests/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export PAPER="${work_dir}/gitlab" GITLAB_TOKEN=right GITLAB_PAUSE=0
export CI_API_V4_URL="https://git.acme.example/api/v4" CI_PROJECT_ID=5
mkdir -p "$PAPER" "${work_dir}/bin"

cat > "${work_dir}/bin/curl" <<'CURL'
#!/usr/bin/env bash
method="GET"
for ((at = 1; at <= $#; at++)); do
  next=$((at + 1))
  case "${!at}" in
    -X) method="${!next}" ;;
    https://*) address="${!at}" ;;
    @-) cat > "${PAPER}/body.json" ;;
  esac
done
place="${address#*/projects/5}"
echo "$method $place" >> "${PAPER}/calls"
name="$(echo "${method} ${place%%\?*}" | tr -c 'A-Za-z0-9\n' '_')"
page="$(sed -n 's/.*[?&]page=\([0-9]*\).*/\1/p' <<< "$place")"
[[ "${page:-1}" == 1 ]] || name="${name}_${page}"
if [[ -f "${PAPER}/${name}" ]]; then
  cat "${PAPER}/${name}"
elif [[ -n "$page" ]]; then
  echo "[]"
else
  echo '{"message": "404 Not found"}'
  exit 22
fi
CURL
chmod +x "${work_dir}/bin/curl"
export PATH="${work_dir}/bin:${PATH}"

factory() {
  case "$1" in
    .repository.default_branch) echo "main" ;;
    *) echo '["boss"]' ;;
  esac
}
. "${source_dir}/factory/plugins/hosts/gitlab/host.sh"

answer() {
  echo "$2" > "${PAPER}/$(echo "$1" | tr -c 'A-Za-z0-9\n' '_')"
}

approval() {
  jq -n --arg at "$1" '[{id: 1, system: true, body: "approved this merge request", created_at: $at, author: {username: "boss"}},
    {id: 2, system: false, body: "approved this merge request", created_at: $at, author: {username: "dev"}}]'
}

reviews() {
  gitlab_reviews 7 | jq -r '[.[] | "\(.user.login) \(.commit_id) \(.state)"] | join(";")'
}

answer "GET /merge_requests/7" '{"iid": 7, "title": "feat: more", "sha": "new", "state": "opened", "detailed_merge_status": "mergeable", "head_pipeline": {"id": 3, "sha": "new"}, "labels": ["risk:low"], "author": {"username": "dev"}, "target_branch": "main", "source_branch": "feat/x", "diff_refs": {"base_sha": "old"}, "source_project_id": 5, "target_project_id": 5}'
answer "GET /merge_requests/7/versions" '[{"id": 2, "head_commit_sha": "new", "created_at": "2026-01-01T12:00:00Z"}, {"id": 1, "head_commit_sha": "old", "created_at": "2026-01-01T10:00:00Z"}]'
answer "GET /merge_requests/7/approvals" '{"approved_by": [{"user": {"username": "boss"}}]}'

answer "GET /merge_requests/7/notes" "$(approval 2026-01-01T13:00:00Z)"
assert_eq "an approval of the head counts, a comment that says so does not" "boss new APPROVED" "$(reviews)"
answer "GET /merge_requests/7/notes" "$(approval 2026-01-01T11:00:00Z)"
assert_eq "an approval from before the last push is one of another commit" "boss older APPROVED" "$(reviews)"
answer "GET /merge_requests/7/versions" '[{"id": 3, "head_commit_sha": "new", "created_at": "2026-01-01T12:00:00Z"}, {"id": 2, "head_commit_sha": "new", "created_at": "2026-01-01T10:30:00Z"}, {"id": 1, "head_commit_sha": "old", "created_at": "2026-01-01T10:00:00Z"}]'
assert_eq "a new target commit does not take an approval away" "boss new APPROVED" "$(reviews)"
answer "GET /merge_requests/7/approvals" '{"approved_by": []}'
assert_eq "an approval taken back is none" "boss new DISMISSED" "$(reviews)"
answer "GET /merge_requests/7/reviewers" '[{"state": "requested_changes", "user": {"username": "eve"}}]'
assert_eq "somebody who asks for changes is heard" "boss new DISMISSED;eve new CHANGES_REQUESTED" "$(reviews)"

checks() {
  gitlab_checks 7 | jq -r '[.statusCheckRollup[] | "\(.name // .context)=\(.conclusion // .state // .status)"] | join(" ")'
}
answer "GET /pipelines/3/jobs" '[{"name": "results", "status": "success"}, {"name": "rules", "status": "failed"}, {"name": "extra", "status": "failed", "allow_failure": true}]'
assert_eq "every job is a check, and results stands for the two required ones" \
  "results=SUCCESS rules=FAILURE extra=NEUTRAL tests-passed=SUCCESS arch-check-passed=SUCCESS" "$(checks)"
answer "GET /pipelines/3/jobs" '[{"name": "results", "status": "created"}]'
assert_eq "a job that waits is not over" "results=IN_PROGRESS tests-passed=PENDING arch-check-passed=PENDING" "$(checks)"
answer "GET /merge_requests/7" "$(jq '.head_pipeline.sha = "old"' "${PAPER}/GET__merge_requests_7")"
assert_eq "the pipeline of an older commit proves nothing" "" "$(checks)"

answer "PUT /merge_requests/7/merge" '{"state": "merged"}'
gitlab_merge 7 new
assert_eq "the merge names the approved commit and squashes" "new true feat: more (!7)" "$(jq -r '"\(.sha) \(.squash) \(.squash_commit_message)"' "${PAPER}/body.json")"
answer "PUT /merge_requests/7/merge" '{"state": "opened"}'
gitlab_merge 7 new
assert_eq "a merge that did not happen is a failure" "1" "$?"

answer "GET /merge_requests/7/diffs" "$(jq -n '[range(100) | {new_path: "a\(.)", old_path: "a\(.)", renamed_file: false}]')"
answer "GET /merge_requests/7/diffs_2" '[]'
echo '[{"new_path": "new.txt", "old_path": "old.txt", "renamed_file": true}]' > "${PAPER}/GET__merge_requests_7_diffs_2"
assert_eq "every page is read, and a renamed file keeps its old name" "101 old.txt" "$(gitlab_files 7 | jq -r '"\(length) \(.[-1].previous_filename)"')"

echo "body" > "${work_dir}/body.md"
answer "GET /members/all" '[{"id": 11, "username": "boss"}, {"id": 12, "username": "dev"}]'
answer "POST /merge_requests" '{"web_url": "https://git.acme.example/8"}'
assert_eq "a request the factory opens" "https://git.acme.example/8" "$(gitlab_open_pull fix/x "revert: x" "${work_dir}/body.md")"
assert_eq "asks an approver to look at it" "[11]" "$(jq -c .reviewer_ids "${PAPER}/body.json")"
rm "${PAPER}/POST__merge_requests"
: > "${PAPER}/calls"
gitlab_open_pull fix/x "revert: x" "${work_dir}/body.md" > /dev/null 2>&1
assert_eq "a request GitLab keeps refusing fails after a few tries" "1 5" "$? $(grep -c '^POST /merge_requests$' "${PAPER}/calls")"

finish
