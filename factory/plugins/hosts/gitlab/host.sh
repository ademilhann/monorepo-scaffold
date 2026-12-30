#!/usr/bin/env bash

GITLAB_PAGE=100
GITLAB_MERGE_LOOKS=15
GITLAB_OPEN_ATTEMPTS=5
GITLAB_PAUSE="${GITLAB_PAUSE:-2}"

gitlab_api() {
  local method="$1" place="$2"
  shift 2
  curl --fail-with-body --silent --show-error --max-time 60 -X "$method" \
    -H @<(echo "PRIVATE-TOKEN: ${GITLAB_TOKEN:?}") "${CI_API_V4_URL:?}/projects/${CI_PROJECT_ID:?}${place}" "$@"
}

gitlab_get() {
  gitlab_api GET "$1" --retry 3
}

gitlab_send() {
  gitlab_api "$1" "$2" -H "Content-Type: application/json" --data-binary @-
}

gitlab_all() {
  local place="$1" page part size separator="?"
  [[ "$place" != *\?* ]] || separator="&"
  for ((page = 1; ; page++)); do
    part="$(gitlab_get "${place}${separator}per_page=${GITLAB_PAGE}&page=${page}")" || return 1
    echo "$part"
    size="$(jq length <<< "$part")"
    ((size == GITLAB_PAGE)) || break
  done | jq -s 'add // []'
}

gitlab_pull() {
  gitlab_get "/merge_requests/$1" | jq '{
    number: .iid, title, body: (.description // ""), web_url,
    state: (if .state == "opened" then "open" else "closed" end),
    merged: (.state == "merged"), merged_by: {login: (.merge_user.username // "")},
    merge_commit_sha: (if .state == "merged" then .merge_commit_sha // .squash_commit_sha // .sha else null end),
    user: {login: .author.username}, labels: [.labels[] | {name: .}],
    base: {ref: .target_branch, sha: .diff_refs.base_sha, repo: {full_name: (.target_project_id | tostring)}},
    head: {ref: .source_branch, sha: .sha, repo: {full_name: (.source_project_id | tostring)}}}'
}

gitlab_head_since() {
  jq -r 'sort_by(.id) | reverse | .[0].head_commit_sha as $head
    | [label $end | .[] | if .head_commit_sha == $head then .created_at else break $end end] | last'
}

gitlab_reviews() {
  local head since approved notes reviewers
  head="$(gitlab_get "/merge_requests/$1" | jq -r .sha)" || return 1
  since="$(gitlab_all "/merge_requests/$1/versions" | gitlab_head_since)" || return 1
  approved="$(gitlab_get "/merge_requests/$1/approvals" | jq '[.approved_by[].user.username]')" || return 1
  notes="$(gitlab_all "/merge_requests/$1/notes?sort=asc&order_by=created_at")" || return 1
  reviewers="$(gitlab_all "/merge_requests/$1/reviewers")" || return 1
  jq -n --arg head "$head" --arg since "$since" --argjson approved "$approved" --argjson notes "$notes" --argjson reviewers "$reviewers" '
    [$notes[] | select(.system and .body == "approved this merge request")
      | .author.username as $login
      | {user: {login: $login}, commit_id: (if .created_at > $since then $head else "older" end),
         state: (if $approved | index($login) then "APPROVED" else "DISMISSED" end)}]
    + [$reviewers[] | select(.state == "requested_changes")
      | {user: {login: .user.username}, commit_id: $head, state: "CHANGES_REQUESTED"}]'
}

gitlab_files() {
  gitlab_all "/merge_requests/$1/diffs" \
    | jq '[.[] | {filename: .new_path} + (if .renamed_file then {previous_filename: .old_path} else {} end)]'
}

gitlab_head_jobs() {
  local pipeline
  pipeline="$(gitlab_get "/merge_requests/$1" | jq -r '. as $request | .head_pipeline | select(. != null and .sha == $request.sha) | .id')" || return 1
  if [[ -z "$pipeline" ]]; then
    echo "[]"
  else
    gitlab_all "/pipelines/${pipeline}/jobs"
  fi
}

gitlab_checks() {
  gitlab_head_jobs "$1" | jq '
    def conclusion: if .status == "success" then "SUCCESS" elif .allow_failure or .status == "manual" then "NEUTRAL"
      elif .status == "failed" then "FAILURE" elif .status == "canceled" then "CANCELLED" else "SKIPPED" end;
    def is_over: .status as $status | ["success", "failed", "canceled", "skipped", "manual"] | index($status) != null;
    {statusCheckRollup: ([.[] | {__typename: "CheckRun", name, workflowName: "Merge request"}
        + (if is_over then {status: "COMPLETED", conclusion: conclusion} else {status: "IN_PROGRESS"} end)]
      + [.[] | select(.name == "results") | ("tests-passed", "arch-check-passed") as $context
        | {__typename: "StatusContext", context: $context,
           state: (if .status == "success" then "SUCCESS" elif is_over then "FAILURE" else "PENDING" end)}])}'
}

gitlab_commits() {
  gitlab_get "/merge_requests/$1" | jq -r .title || return 1
  gitlab_all "/merge_requests/$1/commits" | jq -r '.[].message'
}

gitlab_message_of() {
  gitlab_get "/repository/commits/$1" | jq -r .message
}

gitlab_pull_name() {
  echo "!$1"
}

gitlab_head_ref() {
  echo "refs/merge-requests/$1/head"
}

gitlab_comment() {
  jq -Rs '{body: .}' "$2" | gitlab_send POST "/merge_requests/$1/notes" > /dev/null
}

gitlab_comments() {
  gitlab_all "/merge_requests/$1/notes" | jq -r '.[] | select(.system | not) | .body'
}

gitlab_describe() {
  jq -Rs '{description: .}' "$2" | gitlab_send PUT "/merge_requests/$1" > /dev/null
}

gitlab_labels() {
  gitlab_get "/merge_requests/$1" | jq -r '.labels[]'
}

gitlab_label() {
  jq -n --arg label "$2" '{add_labels: $label}' | gitlab_send PUT "/merge_requests/$1" > /dev/null
}

gitlab_unlabel() {
  jq -n --arg label "$2" '{remove_labels: $label}' | gitlab_send PUT "/merge_requests/$1" > /dev/null
}

gitlab_is_settled() {
  local look status
  for ((look = 0; look < GITLAB_MERGE_LOOKS; look++)); do
    status="$(gitlab_get "/merge_requests/$1" | jq -r .detailed_merge_status)" || return 1
    [[ "$status" == checking || "$status" == unchecked || "$status" == preparing || "$status" == approvals_syncing ]] || return 0
    sleep "$GITLAB_PAUSE"
  done
}

gitlab_merge() {
  local subject
  gitlab_is_settled "$1" || return 1
  subject="$(gitlab_get "/merge_requests/$1" | jq -r '"\(.title) (!\(.iid))"')" || return 1
  jq -n --arg sha "$2" --arg subject "$subject" \
    '{sha: $sha, squash: true, squash_commit_message: $subject, merge_commit_message: $subject, should_remove_source_branch: true}' \
    | gitlab_send PUT "/merge_requests/$1/merge" | jq -e '.state == "merged"' > /dev/null
}

gitlab_recorded() {
  local pipeline job
  [[ "$2" == "full-suites" ]] || return 0
  pipeline="$(gitlab_get "/pipelines?sha=$1&source=merge_request_event" | jq -r '.[0].id // empty')" || return 1
  [[ -n "$pipeline" ]] || return 0
  job="$(gitlab_all "/pipelines/${pipeline}/jobs" | jq -r '.[] | select(.name == "results" and .status == "success") | .id')" || return 1
  [[ -z "$job" ]] || gitlab_get "/jobs/${job}/artifacts/.factory/suites.txt"
}

gitlab_locks() {
  gitlab_all "/issues?labels=$1&state=opened" | jq '[.[] | {number: .iid, title, body: .description, url: .web_url}]'
}

gitlab_open_lock() {
  jq -Rs --arg label "$1" --arg title "$2" '{title: $title, description: ., labels: $label}' "$3" \
    | gitlab_send POST /issues | jq '{number: .iid, url: .web_url}'
}

gitlab_comment_lock() {
  jq -Rs '{body: .}' "$2" | gitlab_send POST "/issues/$1/notes" > /dev/null
}

gitlab_pull_of_branch() {
  gitlab_get "/merge_requests?state=opened&source_branch=$(jq -rn --arg branch "$1" '$branch | @uri')" | jq -r '.[0].web_url // empty'
}

gitlab_approver_ids() {
  local approvers
  approvers="$(factory '.repository.approvers | tojson')"
  gitlab_all "/members/all" | jq --argjson approvers "$approvers" '[.[] | select(.username as $name | $approvers | index($name)) | .id]'
}

gitlab_open_pull() {
  local reviewers request attempt answer
  reviewers="$(gitlab_approver_ids)" || reviewers="[]"
  request="$(jq -Rs --arg branch "$1" --arg title "$2" --arg target "$(factory .repository.default_branch)" --argjson reviewers "$reviewers" \
    '{source_branch: $branch, target_branch: $target, title: $title, description: ., reviewer_ids: $reviewers}' "$3")" || return 1
  for ((attempt = 1; attempt <= GITLAB_OPEN_ATTEMPTS; attempt++)); do
    if answer="$(gitlab_send POST /merge_requests <<< "$request")"; then
      jq -r .web_url <<< "$answer"
      return 0
    fi
    sleep "$GITLAB_PAUSE"
  done
  echo "$answer" >&2
  return 1
}

gitlab_start_release() {
  echo "the release of !$1 goes on by itself when the checks are over"
}

gitlab_run_url() {
  echo "${CI_PIPELINE_URL:-}"
}
