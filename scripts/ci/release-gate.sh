#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

MAIN_BRANCH="$(factory .repository.default_branch)"
APPROVERS="$(factory '.repository.approvers | join(" ")')"
RELEASE_PREFIX="$(factory .ci.branches.release_prefix)"
REQUEST_BRANCH_PREFIX="$(factory .ci.branches.request_prefix)"
MANUAL_STEPS_HEADING="$(factory .ci.release.manual_steps_heading)"
UNIT_PATTERNS="$(factory '.units[] | .name as $unit
  | (.include[] | [$unit, "include", .]), (.exclude[] | [$unit, "exclude", .]) | @tsv')"
RELEASE_ORDER="$(factory '[.units[].name] | join(" ")')"
PROJECT_PATHS="$(factory '.projects[] | select(.open_to_requests != false) | .path')"
read_list IGNORED_PATHS ".ci.release.ignored_paths[]"
read_list REQUIRED_CHECKS ".ci.release.required_checks[]"
read_list EXEMPT_AUTHORS ".ci.release.exempt_authors[]"
read_list REQUEST_PATHS ".ci.release.request_paths[]"
read_list REQUEST_EXTRA_PATHS ".ci.release.request_extra_paths[]"
read_list GATE_PATHS ".ci.risk.gates[]"

units_of_path() {
  local path="$1" unit kind pattern included=" " excluded=" "
  while IFS=$'\t' read -r unit kind pattern; do
    [[ -n "$pattern" && "$path" == $pattern ]] || continue
    if [[ "$kind" == "include" ]]; then
      included+="${unit} "
    else
      excluded+="${unit} "
    fi
  done <<< "$UNIT_PATTERNS"
  for unit in $included; do
    [[ "$excluded" == *" ${unit} "* ]] || echo "$unit"
  done
}

release_units() {
  local path touched=" " unit selected=""
  while IFS= read -r path || [[ -n "$path" ]]; do
    [[ -n "$path" ]] || continue
    matches_any "$path" "${IGNORED_PATHS[@]}" && continue
    touched+="$(units_of_path "$path" | tr '\n' ' ') "
  done
  for unit in $RELEASE_ORDER; do
    if [[ "$touched" == *" ${unit} "* ]]; then
      selected="${selected:+${selected} }${unit}"
    fi
  done
  printf '%s\n' "$selected"
}

bump_level() {
  local line level="patch"
  while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "$line" =~ ^[a-z]+(\([a-z0-9-]+\))?!: || "$line" == "BREAKING CHANGE:"* ]]; then
      echo "major"
      return 0
    fi
    if [[ "$line" =~ ^feat(\([a-z0-9-]+\))?: ]]; then
      level="minor"
    fi
  done
  echo "$level"
}

matches_exactly() {
  local value="$1" candidate
  shift
  for candidate in "$@"; do
    [[ "$value" == "$candidate" ]] && return 0
  done
  return 1
}

unticked_manual_steps() {
  local author="$1" skip_tests="${2:-false}" irreversible="${3:-false}"
  local section_required=1 skip_required=0 contract_required=0
  if matches_exactly "$author" "${EXEMPT_AUTHORS[@]}"; then
    section_required=0
  fi
  if [[ "$skip_tests" == "true" ]]; then
    skip_required=1
  fi
  if [[ "$irreversible" == "true" ]]; then
    contract_required=1
  fi
  tr -d '\r' | awk -v section_required="$section_required" -v skip_required="$skip_required" \
    -v contract_required="$contract_required" -v heading="## ${MANUAL_STEPS_HEADING}" '
    /^## / { sub(/[[:space:]]+$/, ""); in_section = ($0 == heading); if (in_section) seen = 1; next }
    in_section && /^[[:space:]]*- \[ \]/ { sub(/^[[:space:]]*/, ""); print }
    in_section && /^[[:space:]]*- \[[xX]\].*\[skip-tests?\]/ { skip_acknowledged = 1 }
    in_section && /^[[:space:]]*- \[[xX]\].*\[contract-migration\]/ { contract_acknowledged = 1 }
    END {
      if (!seen && section_required) print "- [ ] The pull request body has no `" heading "` section"
      if (skip_required && !skip_acknowledged) print "- [ ] The head commit carries `[skip-tests]`, so no test ran: add `- [x] [skip-tests]` to this section to release it untested"
      if (contract_required && !contract_acknowledged) print "- [ ] A migration breaks the previous API version, so the API cannot be rolled back: add `- [x] [contract-migration]` to this section to accept that"
    }
  '
}

waives_red_proof() {
  tr -d '\r' | awk -v heading="## ${MANUAL_STEPS_HEADING}" '
    /^## / { sub(/[[:space:]]+$/, ""); in_section = ($0 == heading); next }
    in_section && /^[[:space:]]*- \[[ xX]\].*\[no-red-test\]/ { waived = 1 }
    END { print (waived ? "true" : "false") }
  '
}

required_checks() {
  if grep -q '^code/'; then
    echo "${REQUIRED_CHECKS[*]}"
  fi
}

blocking_checks() {
  local own_workflow="$1"
  shift
  jq -r --arg own "$own_workflow" '
    [.statusCheckRollup[]
      | select(.__typename == "StatusContext" or (.workflowName | startswith($own) | not))] as $runs
    | ($runs[]
        | if .__typename == "StatusContext" then
            select(.state != "SUCCESS") | "\(.context): \(.state)"
          elif .status != "COMPLETED" then "\(.name): \(.status)"
          else select(.conclusion as $c | ["SUCCESS", "SKIPPED", "NEUTRAL"] | index($c) | not)
               | "\(.name): \(.conclusion)"
          end),
      ($ARGS.positional[] | . as $required
        | select([$runs[] | .name // .context] | index($required) | not)
        | "\($required): EXPECTED")
  ' --args "$@"
}

approved_head() {
  local approvers="$1" head_sha="$2"
  jq -r --arg approvers "$approvers" --arg head "$head_sha" '
    ($approvers | split(" ")) as $allowed
    | [.[] | select(.state != "COMMENTED" and (.user.login as $login | $allowed | index($login)))]
    | group_by(.user.login) | map(last)
    | if any(.[]; .state == "CHANGES_REQUESTED") then "no"
      elif any(.[]; .state == "APPROVED" and .commit_id == $head) then "yes"
      else "no" end
  '
}

release_authorization() {
  local approvers="$1" input head_sha
  input="$(cat)"
  if [[ "$(jq -r --arg main "$MAIN_BRANCH" '.pr | .base.ref == $main and .head.repo.full_name == .base.repo.full_name' <<< "$input")" != "true" ]]; then
    echo "no"
    return 0
  fi
  if [[ "$(jq -r --arg approvers "$approvers" \
    '.pr | .merged and (.merged_by.login as $login | $approvers | split(" ") | index($login) != null)' <<< "$input")" == "true" ]]; then
    echo "merged"
    return 0
  fi
  head_sha="$(jq -r .pr.head.sha <<< "$input")"
  if [[ "$(jq -r .pr.state <<< "$input")" == "open" \
    && "$(jq .reviews <<< "$input" | approved_head "$approvers" "$head_sha")" == "yes" ]]; then
    echo "approve"
    return 0
  fi
  echo "no"
}

unreleased_units() {
  local merge_sha="$1" project selected=""
  for project in $(cat); do
    if ! git merge-base --is-ancestor "$merge_sha" "refs/remotes/origin/${RELEASE_PREFIX}${project}" 2>/dev/null; then
      selected="${selected:+${selected} }${project}"
    fi
  done
  printf '%s\n' "$selected"
}

pull_request_of() {
  sed -nE 's/^Merge pull request #([0-9]+) .*/\1/p; s/.*\([#!]([0-9]+)\)$/\1/p' <<< "$1" | head -1
}

riding_pull_requests() {
  local ref="$1" project released sha subject number touched
  for project in $(cat); do
    released="refs/remotes/origin/${RELEASE_PREFIX}${project}"
    git rev-parse --quiet --verify "$released" > /dev/null || continue
    while read -r sha subject; do
      number="$(pull_request_of "$subject")"
      [[ -n "$number" ]] || continue
      touched="$(git diff --name-only "${sha}^1" "$sha" | release_units)"
      if [[ " ${touched} " == *" ${project} "* ]]; then
        echo "$number"
      fi
    done < <(git log --first-parent --format='%H %s' "${released}..${ref}")
  done | sort -un
}

request_may_change() {
  local path="$1" folder pattern
  [[ "$path" == *..* ]] && return 1
  matches_any "$path" "${GATE_PATHS[@]}" && return 1
  matches_any "$path" "${REQUEST_EXTRA_PATHS[@]}" && return 0
  while IFS= read -r folder; do
    for pattern in "${REQUEST_PATHS[@]}"; do
      [[ -n "$folder" && "$path" == "$folder"/$pattern ]] && return 0
    done
  done <<< "$PROJECT_PATHS"
  return 1
}

out_of_scope_paths() {
  local branch="$1" path
  [[ "$branch" == "$REQUEST_BRANCH_PREFIX"* ]] || return 0
  while IFS= read -r path || [[ -n "$path" ]]; do
    [[ -n "$path" ]] || continue
    request_may_change "$path" || printf '%s\n' "$path"
  done
}

main() {
  local command="${1:-}"
  shift || true
  case "$command" in
    units) release_units ;;
    bump) bump_level ;;
    manual-steps) unticked_manual_steps "${1:?pr author login required}" "${2:-false}" "${3:-false}" ;;
    waives-red-proof) waives_red_proof ;;
    required-checks) required_checks ;;
    checks) blocking_checks "${1:?own workflow name required}" "${@:2}" ;;
    approved) approved_head "${1:-$APPROVERS}" "${2:?head sha required}" ;;
    authorized) release_authorization "${1:-$APPROVERS}" ;;
    out-of-scope) out_of_scope_paths "${1:?branch required}" ;;
    riding) riding_pull_requests "${1:?ref required}" ;;
    unreleased) unreleased_units "${1:?merge sha required}" ;;
    *)
      echo "usage: release-gate.sh units|bump|manual-steps <pr-author> [<skip-tests>] [<irreversible>]|waives-red-proof|required-checks|checks <own-workflow> [<required>...]|approved <approvers> <head-sha>|authorized [<approvers>]|out-of-scope <branch>|riding <ref>|unreleased <merge-sha> < input" >&2
      return 2 ;;
  esac
}

[ -n "${RELEASE_GATE_NO_MAIN:-}" ] || main "$@"
