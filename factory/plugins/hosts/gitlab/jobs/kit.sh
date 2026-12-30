#!/usr/bin/env bash

JOBS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CI_SCRIPTS="${JOBS_DIR}/../../../../../scripts/ci"
. "${CI_SCRIPTS}/../lib/config.sh"
. "${CI_SCRIPTS}/../host/host.sh"

NOTES="${CI_PROJECT_DIR:-.}/.factory"
MAIN_BRANCH="$(factory .repository.default_branch)"
RELEASE_PREFIX="$(factory .ci.branches.release_prefix)"
PULL_REQUEST_PLACE="pull-requests/"

payload() {
  if [[ -f "${TRIGGER_PAYLOAD:-}" ]]; then
    jq -r "$1 // empty" "$TRIGGER_PAYLOAD"
  else
    jq -r "$1 // empty" <<< "${TRIGGER_PAYLOAD:-null}"
  fi
}

number_of_deployment() {
  local place
  place="$(payload .environment)"
  [[ "$place" == "${PULL_REQUEST_PLACE}"* ]] && echo "${place#"$PULL_REQUEST_PLACE"}"
}

merge_request_number() {
  local number
  case "$(payload .object_kind)" in
    merge_request) number="$(payload .object_attributes.iid)" ;;
    deployment) number="$(number_of_deployment)" ;;
  esac
  [[ "${number:-}" =~ ^[0-9]+$ ]] && echo "$number"
}

push_with_token() {
  git remote set-url origin "${CI_SERVER_PROTOCOL}://oauth2:${GITLAB_TOKEN}@${CI_SERVER_HOST}:${CI_SERVER_PORT}/${CI_PROJECT_PATH}.git"
}

fetch_branches() {
  git fetch --quiet origin '+refs/heads/*:refs/remotes/origin/*'
}

base_rules() {
  local file="$1" ref="origin/${CI_MERGE_REQUEST_TARGET_BRANCH_NAME}" folder="${RUNNER_TEMP}/base"
  if ! git cat-file -e "${ref}:${file}" 2> /dev/null; then
    echo "."
    return
  fi
  if [[ ! -d "$folder" ]]; then
    git worktree prune
    git worktree add --quiet --detach "$folder" "$ref" >&2 || return 1
  fi
  echo "$folder"
}
