#!/usr/bin/env bash

github_pull() {
  gh api "repos/${GITHUB_REPOSITORY}/pulls/$1"
}

github_reviews() {
  gh api --paginate "repos/${GITHUB_REPOSITORY}/pulls/$1/reviews" | jq -s 'add'
}

github_files() {
  gh api --paginate "repos/${GITHUB_REPOSITORY}/pulls/$1/files?per_page=100"
}

github_checks() {
  gh pr view "$1" --json statusCheckRollup
}

github_commits() {
  gh pr view "$1" --json commits,title --jq '.title, (.commits[] | .messageHeadline, .messageBody)'
}

github_message_of() {
  gh api "repos/${GITHUB_REPOSITORY}/commits/$1" --jq .commit.message
}

github_pull_name() {
  echo "#$1"
}

github_head_ref() {
  echo "refs/pull/$1/head"
}

github_comment() {
  gh api "repos/${GITHUB_REPOSITORY}/issues/$1/comments" -F body=@"$2" > /dev/null
}

github_comments() {
  gh api --paginate "repos/${GITHUB_REPOSITORY}/issues/$1/comments" --jq '.[].body'
}

github_describe() {
  gh api -X PATCH "repos/${GITHUB_REPOSITORY}/pulls/$1" -F body=@"$2" > /dev/null
}

github_labels() {
  gh api "repos/${GITHUB_REPOSITORY}/issues/$1/labels" --jq '.[].name'
}

github_label() {
  gh api "repos/${GITHUB_REPOSITORY}/issues/$1/labels" -f "labels[]=$2" > /dev/null
}

github_unlabel() {
  gh api -X DELETE "repos/${GITHUB_REPOSITORY}/issues/$1/labels/${2//:/%3A}" > /dev/null 2>&1 || true
}

github_merge() {
  GH_TOKEN="${MERGE_TOKEN:?}" gh pr merge "$1" --squash --match-head-commit "$2"
}

github_record() {
  gh api "repos/${GITHUB_REPOSITORY}/statuses/$1" -f state="$2" -f context="$3" -f description="$4" -f target_url="$(github_run_url)" > /dev/null
}

github_recorded() {
  gh api "repos/${GITHUB_REPOSITORY}/commits/$1/status?per_page=100" \
    --jq ".statuses[] | select(.context == \"$2\" and .state == \"success\") | .description"
}

github_locks() {
  gh api "repos/${GITHUB_REPOSITORY}/issues?labels=$1&state=open&per_page=100" \
    | jq '[.[] | {number, title, body, url: .html_url}]'
}

github_open_lock() {
  gh label create "$1" --color B60205 --description "Stops releases of the listed units" --force > /dev/null
  gh api "repos/${GITHUB_REPOSITORY}/issues" -f title="$2" -F body=@"$3" -f "labels[]=$1" | jq '{number, url: .html_url}'
}

github_comment_lock() {
  gh issue comment "$1" --body-file "$2" > /dev/null
}

github_pull_of_branch() {
  gh pr list --head "$1" --state open --json url --jq '.[0].url // empty'
}

github_open_pull() {
  local url
  url="$(gh pr create --base "$(factory .repository.default_branch)" --head "$1" --title "$2" --body-file "$3")" || return 1
  gh pr edit "$url" --add-reviewer "$(factory '.repository.approvers | join(",")')" > /dev/null || echo "no reviewer was asked" >&2
  echo "$url"
}

github_start_release() {
  gh workflow run release-on-approve.yml --ref "$(factory .repository.default_branch)" -f pr="$1" -f round="$2"
}

github_run_url() {
  echo "${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID:-}"
}
