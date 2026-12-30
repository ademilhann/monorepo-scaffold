#!/usr/bin/env bash

set -eo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${SCRIPT_DIR}/../lib/config.sh"
. "${SCRIPT_DIR}/../host/host.sh"

MAIN="$(factory .repository.default_branch)"
RELEASE_PREFIX="$(factory .ci.branches.release_prefix)"
HEADING="$(factory .ci.release.manual_steps_heading)"
REFUSED_LABEL="$(factory .ci.labels.release_refused)"
AUTO_LABEL="$(factory .ci.labels.release_auto)"
LOCK_LABEL="$(factory .ci.labels.release_lock)"
WAIT_ATTEMPTS="${CHECK_WAIT_ATTEMPTS:-$(factory .ci.release.check_wait_attempts)}"
WAIT_SECONDS="$(factory .ci.release.check_wait_seconds)"
WAIT_ROUNDS="$(factory .ci.release.check_wait_rounds)"
RUNNING='(QUEUED|IN_PROGRESS|PENDING|WAITING|REQUESTED|EXPECTED)$'
PULL_HEAD="refs/remotes/pr/head"
ROUND="${ROUND:-1}"

gate() {
  bash "${SCRIPT_DIR}/release-gate.sh" "$@"
}

refuse() {
  bash "${SCRIPT_DIR}/release-refuse.sh" || exit 1
}

step() {
  echo "== $1"
}

field() {
  jq -r "$1 // empty" pr.json
}

read_pull_request() {
  step "Look at the approval of ${PR_NUMBER}"
  host pull "$PR_NUMBER" > pr.json
  host reviews "$PR_NUMBER" > reviews.json
  host files "$PR_NUMBER" > files.json
  jq -r '.[].filename' files.json > files.txt
  field .body > pr-body.md
  MODE="$(jq -n --slurpfile pr pr.json --slurpfile reviews reviews.json '{pr: $pr[0], reviews: $reviews[0]}' | gate authorized)"
  HEAD_SHA="$(field .head.sha)"
  MERGE_SHA="$(field .merge_commit_sha)"
  AUTHOR="$(field .user.login)"
  export MODE MERGE_SHA
}

require_product_code_only() {
  step "Refuse a request that leaves the product code"
  jq -r '.[] | .filename, (.previous_filename // empty)' files.json | gate out-of-scope "$(field .head.ref)" > out-of-scope.txt
  [[ -s out-of-scope.txt ]] || return 0
  {
    echo "**The release stopped:** a request may only change product code, and this one also changes:"
    echo
    sed 's/^/- /' out-of-scope.txt
    echo
    echo "Move those changes to a pull request of their own."
  } | refuse
}

find_irreversible_migrations() {
  step "Look for migrations the previous version cannot run on"
  git fetch --quiet origin "+$(host head_ref "$PR_NUMBER"):${PULL_HEAD}"
  bash "${SCRIPT_DIR}/migration-guard.sh" irreversible "$(field .base.sha)" "$PULL_HEAD" | tee irreversible.txt
}

require_manual_steps() {
  step "Refuse while a manual step is open"
  local irreversible=false message skipped unticked
  [[ ! -s irreversible.txt ]] || irreversible=true
  message="$(host message_of "$HEAD_SHA")"
  skipped="$(SKIP_FLAGS_NO_MAIN=1 . "${SCRIPT_DIR}/detect-skip-flags.sh" && compute_flags "$message" | sed -n 's/^skip_tests=//p')"
  unticked="$(gate manual-steps "$AUTHOR" "$skipped" "$irreversible" < pr-body.md)"
  [[ -n "$unticked" ]] || return 0
  {
    echo "**The release waits:** a step under \`## ${HEADING}\` is not ticked."
    echo
    sed 's/^- \[ \] /- /' <<< "$unticked"
    echo
    echo "Tick the boxes in the description of the pull request, and the release goes on by itself."
  } | refuse
}

wait_for_checks() {
  step "Wait for every check to finish green"
  local required blocking attempt
  required="$(gate required-checks < files.txt)"
  for ((attempt = 1; attempt <= WAIT_ATTEMPTS; attempt++)); do
    host checks "$PR_NUMBER" > checks.json
    # shellcheck disable=SC2086
    blocking="$(gate checks "${OWN_WORKFLOW:-Release on Approval}" $required < checks.json)"
    [[ -n "$blocking" ]] || return 0
    if ! grep -qvE ": ${RUNNING}" <<< "$blocking"; then
      echo "waiting for: $(tr '\n' ' ' <<< "$blocking")"
      ((attempt == WAIT_ATTEMPTS)) || sleep "$WAIT_SECONDS"
      continue
    fi
    {
      echo "**The release stopped:** a check is not green."
      echo
      sed 's/^/- /' <<< "$blocking"
      echo
      echo "Approve again when the checks are green. If the pull request is already merged, editing its description is enough."
    } | refuse
  done
  if ((ROUND < WAIT_ROUNDS)); then
    host start_release "$PR_NUMBER" "$((ROUND + 1))"
    echo "The checks are still running; a new run goes on waiting."
    exit 0
  fi
  echo "**The release stopped:** the checks did not finish in time. Approve again when they have. If the pull request is already merged, edit its description." | refuse
}

clear_refusal() {
  host unlabel "$PR_NUMBER" "$REFUSED_LABEL"
  git fetch --quiet origin '+refs/heads/*:refs/remotes/origin/*'
}

require_no_lock() {
  step "Refuse while a rolled back release locks the same unit"
  local locks
  host locks "$LOCK_LABEL" > locks.json
  locks="$(bash "${SCRIPT_DIR}/release-lock.sh" blocking pr-body.md "$TOUCHED" < locks.json)"
  [[ -n "$locks" ]] || return 0
  {
    echo "**The release stopped:** an earlier release of the same unit was taken back. Its revert or its fix has to be merged first."
    echo
    sed 's/^/- Lock: #/' <<< "$locks"
    echo
    echo "If this pull request fixes the problem, write \`Closes #<lock>\` in its description."
  } | refuse
}

require_clean_shipment() {
  step "Look at everything this release ships"
  local until="origin/${MAIN}" riding number unit branch unticked
  [[ "$MODE" != "merged" ]] || until="$MERGE_SHA"
  : > refused.txt
  riding="$(gate riding "$until" <<< "$TOUCHED")"
  for number in $riding; do
    [[ "$number" != "$PR_NUMBER" ]] || continue
    host labels "$number" > labels.txt
    if grep -qxF -- "$REFUSED_LABEL" labels.txt; then
      echo "- $(host pull_name "$number")" >> refused.txt
    fi
  done
  if [[ -s refused.txt ]]; then
    {
      echo "**The release stopped:** the default branch holds another pull request whose release was stopped, and it would go live with this one."
      echo
      cat refused.txt
      echo
      echo "Solve what its comment says and edit its description. After its release, approve this one again."
    } | refuse
  fi
  cp irreversible.txt shipped.txt
  for unit in $TOUCHED; do
    branch="origin/${RELEASE_PREFIX}${unit}"
    git rev-parse --quiet --verify "$branch" > /dev/null || continue
    bash "${SCRIPT_DIR}/migration-guard.sh" irreversible "$branch" "$until" >> shipped.txt
  done
  IRREVERSIBLE="$(bash "${SCRIPT_DIR}/release-plan.sh" irreversible "$TOUCHED" < shipped.txt)"
  [[ -n "$IRREVERSIBLE" ]] || return 0
  unticked="$(gate manual-steps "$AUTHOR" false true < pr-body.md)"
  [[ -n "$unticked" ]] || return 0
  {
    echo "**The release waits:** it ships a migration that breaks the previous version of ${IRREVERSIBLE}."
    echo
    sort -u shipped.txt | sed 's/^/    /'
    echo
    sed 's/^- \[ \] /- /' <<< "$unticked"
  } | refuse
}

plan_release() {
  step "Plan the release"
  host commits "$PR_NUMBER" > commits.txt
  bash "${SCRIPT_DIR}/release-plan.sh" plan < files.txt > plan.txt
  printf 'bump=%s\n' "$(gate bump < commits.txt)" >> plan.txt
  cat plan.txt
}

read_passed_suites() {
  host recorded "$HEAD_SHA" full-suites | bash "${SCRIPT_DIR}/tested-suites.sh" entries
}

merge_approved_commit() {
  step "Merge the approved commit"
  [[ "$MODE" == "approve" ]] || return 0
  host label "$PR_NUMBER" "$AUTO_LABEL"
  if ! host merge "$PR_NUMBER" "$HEAD_SHA"; then
    host unlabel "$PR_NUMBER" "$AUTO_LABEL"
    echo "**The merge failed:** the pull request conflicts with the default branch, or it changed after the approval. Approve it again when it is up to date." | refuse
  fi
  host pull "$PR_NUMBER" > pr.json
  MERGE_SHA="$(field .merge_commit_sha)"
  [[ -n "$MERGE_SHA" ]]
}

decide() {
  local suites name value
  read_pull_request
  if [[ "$MODE" == "no" ]]; then
    echo "${PR_NUMBER} is neither approved on its head commit nor merged by an approver; nothing to release"
    return 0
  fi
  require_product_code_only
  find_irreversible_migrations
  require_manual_steps
  wait_for_checks
  clear_refusal
  TOUCHED="$(gate units < files.txt)"
  require_no_lock
  require_clean_shipment
  plan_release
  if ! grep -qx 'ready=true' plan.txt; then
    echo "every unit of this pull request is released already"
    return 0
  fi
  suites="$(read_passed_suites)" || suites=""
  merge_approved_commit
  put irreversible "$IRREVERSIBLE"
  put passed-suites "$suites"
  put merge-sha "$MERGE_SHA"
  while IFS='=' read -r name value; do put "$name" "$value"; done < plan.txt
}

waits() {
  read_pull_request
  if [[ "$MODE" == "no" || -n "$(gate manual-steps "$AUTHOR" < pr-body.md)" ]]; then
    echo "not approved or merged yet, or a manual step is still open; nothing to start"
    put waits true
  fi
}

say_broken() {
  echo "**The release did not start:** the gate met an unexpected error ([workflow run]($(host run_url))). If it was temporary, approve again, or edit the description if the pull request is already merged." | refuse
}

case "${1:-}" in
  decide) decide ;;
  waits) waits ;;
  broken) say_broken ;;
  *)
    echo "usage: gate.sh decide | waits | broken" >&2
    exit 2 ;;
esac
