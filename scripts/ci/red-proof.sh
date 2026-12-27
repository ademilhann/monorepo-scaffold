#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

PRODUCT_CODE=()
read_list PRODUCT_CODE '.projects[] | .path as $path | .product_code[] | "\($path)/\(.)"'
FIX_SUBJECT='^fix(\([a-z0-9-]+\))?!?:'
AUTOMATIC_ROLLBACK='^fix\(all\): roll back PR #[0-9]+$'

fix_commits() {
  git log --no-merges --format='%H %s' "$1..$2" | while read -r sha subject; do
    [[ "$subject" =~ $FIX_SUBJECT && ! "$subject" =~ $AUTOMATIC_ROLLBACK ]] && echo "$sha"
  done
}

paths_of() {
  git show --format= --name-only "$1"
}

paths_changed_before() {
  local old="$1" fix="$2" fixes sha
  fixes="$(fix_commits "$old" "$fix")"
  for sha in $(git log --no-merges --format=%H "$old..$fix"); do
    [[ "$fixes" == *"$sha"* ]] || paths_of "$sha"
  done
}

product_logic_of() {
  local path
  path="$(project "$1" .path)"
  sed -n "s|^${path}/||p" | grep -E "$(project "$1" .logic)" | grep -vE "$(project "$1" .test_files)" \
    | grep -v '/translation/messages/' | sed "s|^|${path}/|"
}

fixes_logic() {
  local old="$1" head="$2" project="$3" sha
  for sha in $(fix_commits "$old" "$head"); do
    if [[ -n "$(paths_of "$sha" | product_logic_of "$project" \
      | grep -vxF -f <(paths_changed_before "$old" "$sha"))" ]]; then
      return 0
    fi
  done
  return 1
}

changed_tests() {
  local old="$1" head="$2" path
  path="$(project "$3" .path)"
  git diff --name-only --no-renames --diff-filter=AM "$old" "$head" -- "$path" \
    | sed "s|^${path}/||" | grep -E "$(project "$3" .test_files)"
}

restore_old_product_code() {
  local old="$1" head="$2" name="$3" path tests
  tests="$(project "$name" .test_files)"
  git rm -rfq --ignore-unmatch "${PRODUCT_CODE[@]}"
  for path in "${PRODUCT_CODE[@]}"; do
    if git cat-file -e "$old:$path" 2>/dev/null; then
      git checkout -q "$old" -- "$path"
    fi
  done
  path="$(project "$name" .path)"
  git ls-tree -r --name-only "$head" -- "$path" | sed "s|^${path}/||" | grep -E "$tests" | sed "s|^|${path}/|" \
    | while IFS= read -r file; do git checkout -q "$head" -- "$file"; done
}

share_packages() {
  local installed="$1/node_modules" copy="$2/node_modules"
  [[ ! -d "$1/.venv" ]] || ln -s "$1/.venv" "$2/.venv"
  [[ -d "$installed" ]] || return 0
  cp -al "$installed" "$copy" 2>/dev/null || { rm -rf "$copy" && cp -R "$installed" "$copy"; }
}

maven_verdict() {
  local classes
  classes="$(printf '%s\n' "$@" | sed -E 's|.*/||; s|\.kt$||' | paste -sd, -)"
  mvn -B test "-Dtest=${classes}" -Dsurefire.failIfNoSpecifiedTests=false >&2
  if ! compgen -G 'target/surefire-reports/TEST-*.xml' > /dev/null; then
    echo "not-compiled"
  elif grep -qE '^<testsuite [^>]*(errors|failures)="[1-9]' target/surefire-reports/TEST-*.xml; then
    echo "proved"
  else
    echo "not-red"
  fi
}

node_verdict() {
  local report="$1"
  if [[ ! -s "$report" ]]; then
    echo "not-compiled"
    return 0
  fi
  jq -r '
    if any(.testResults[].assertionResults[]; .status == "failed") then "proved"
    elif any(.testResults[]; .status == "failed") then "not-compiled"
    else "not-red" end' "$report"
}

go_verdict() {
  local report="$1" names packages=() folder
  shift
  while IFS= read -r folder; do
    packages+=("./${folder}")
  done < <(dirname "$@" | sort -u)
  names="$(cat "$@" | sed -nE 's/^func (Test[A-Za-z0-9_]+)\(.*/\1/p' | paste -sd '|' -)"
  "${TEST_WRAPPER[@]}" go test -json -run "^(${names})\$" "${packages[@]}" > "$report" 2>&2
  grep '^{' "$report" | jq -rs '
    if any(.[]; .Action == "fail" and .Test != null) then "proved"
    elif any(.[]; .Action == "fail" or .Action == "build-fail") then "not-compiled"
    elif any(.[]; .Action == "pass" and .Test != null) then "not-red"
    else "not-compiled" end'
}

python_verdict() {
  local report="$1" python=".venv/bin/python"
  shift
  [[ -x "$python" ]] || python="python3"
  PYTHONDONTWRITEBYTECODE=1 "$python" -m unittest "$@" 2> "$report" >&2
  cat "$report" >&2
  if grep -qE 'unittest\.loader\._FailedTest|^(ImportError|SyntaxError|ModuleNotFoundError)' "$report"; then
    echo "not-compiled"
  elif grep -q '^FAILED' "$report"; then
    echo "proved"
  elif grep -q '^OK' "$report"; then
    echo "not-red"
  else
    echo "not-compiled"
  fi
}

run_changed_tests() {
  local runner="$1" report="$2"
  shift 2
  case "$runner" in
    maven) maven_verdict "$@" ;;
    go) go_verdict "$report" "$@" ;;
    unittest) python_verdict "$report" "$@" ;;
    vitest)
      npx vitest run --reporter=json "--outputFile=$report" "$@" >&2
      node_verdict "$report" ;;
    jest)
      npx jest --ci --json "--outputFile=$report" --runTestsByPath "$@" >&2
      node_verdict "$report" ;;
  esac
}

run_on_both_versions() {
  local name="$1" old="$2" head="$3" report="$4" verdict path runner
  shift 4
  path="$(project "$name" .path)"
  runner="$(project "$name" .test_runner)"
  read -ra TEST_WRAPPER <<< "$(project "$name" '.test_wrapper // "env"')"
  restore_old_product_code "$old" "$head" "$name"
  verdict="$(cd "$path" && run_changed_tests "$runner" "$report" "$@")"
  if [[ "$verdict" == "proved" ]]; then
    git reset -q --hard "$head"
    rm -rf "$path/target" "$report"
    [[ "$(cd "$path" && run_changed_tests "$runner" "$report" "$@")" == "not-red" ]] || verdict="still-red"
  fi
  echo "$verdict"
}

run_proof() {
  local head="$2" name="$3" old root scratch path
  local -a tests=()
  old="$(git merge-base "$1" "$head")" || return 1
  if ! fixes_logic "$old" "$head" "$name"; then
    echo "not-needed"
    return 0
  fi
  while IFS= read -r path; do
    tests+=("$path")
  done < <(changed_tests "$old" "$head" "$name")
  if [[ "${#tests[@]}" -eq 0 ]]; then
    echo "no-test"
    return 0
  fi
  root="$(git rev-parse --show-toplevel)" || return 1
  scratch="$(mktemp -d)" || return 1
  git worktree add -q --detach "$scratch/old" "$head" >&2 || return 1
  (
    cd "$scratch/old" || exit 1
    path="$(project "$name" .path)"
    share_packages "$root/$path" "$path"
    run_on_both_versions "$name" "$old" "$head" "$scratch/report.json" "${tests[@]}"
  )
  git worktree remove --force "$scratch/old" >&2
  rm -rf "$scratch"
}

proof_passes() {
  case "$1" in
    proved | not-needed | not-compiled) echo "true" ;;
    not-red | no-test) echo "$2" ;;
    *) echo "false" ;;
  esac
}

main() {
  local command="${1:-}"
  shift || true
  case "$command" in
    run) run_proof "${1:?base ref required}" "${2:?head ref required}" "${3:?project required}" ;;
    passes) proof_passes "${1-}" "${2:?waived required}" ;;
    *)
      echo "usage: red-proof.sh run <base> <head> <project> | passes <verdict> <waived>" >&2
      return 2 ;;
  esac
}

main "$@"
