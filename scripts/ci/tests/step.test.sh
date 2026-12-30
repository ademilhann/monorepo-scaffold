#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source_dir="$(cd "${tests_dir}/../../.." && pwd)"
. "${tests_dir}/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export GIT_CONFIG_GLOBAL="${work_dir}/gitconfig"
git config --global user.name test
git config --global user.email test@example.com

shop="${work_dir}/shop"
mkdir -p "${shop}/factory/plugins/steps" "${work_dir}/bin"
cp -R "${source_dir}/factory" "${source_dir}/scripts" "$shop"
steps="${shop}/factory/plugins/steps"

add_step() {
  local name="$1" manifest="$2"
  mkdir -p "${steps}/${name}"
  printf 'contract: 1\nkind: step\nname: %s\ntitle: %s\nstage: pull_request\n%s\n' "$name" "$name" "$manifest" > "${steps}/${name}/plugin.yml"
  cat > "${steps}/${name}/run.sh"
}

add_step talks 'blocks: true
needs: [description]
writes: [comment, description]' <<'STEP'
. "${FACTORY_ROOT}/scripts/ci/step-kit.sh"
echo "token=[${GH_TOKEN:-}${GITHUB_TOKEN:-}]" >&2
[[ -n "${SAYS:-}" ]] && printf '%s' "$SAYS" > "$STEP_OUTPUT"
STEP
add_step quiet 'blocks: false
needs: []
writes: []' <<'STEP'
. "${FACTORY_ROOT}/scripts/ci/step-kit.sh"
answer "${VERDICT:-fail}" "on $(input .branch)" "${PART:-}" text
STEP
sed 's/^ci:/ci:\n  steps: [branch_name, commit_lint, talks, quiet]/' "${source_dir}/factory/tests/fixture.yml" > "${shop}/factory.yml"

cat > "${work_dir}/bin/gh" <<'SHIM'
#!/usr/bin/env bash
call="$*"
case "$call" in
  *"-X PATCH"*) cp "${call##*body=@}" "${SHIM_DIR}/description" ;;
  *"/comments -F"*) cp "${call##*body=@}" "${SHIM_DIR}/posted" ;;
  *"/comments --jq"*) cat "${SHIM_DIR}/comments" ;;
  *"/pulls/"*) jq -Rs '{body: rtrimstr("\n")}' "${SHIM_DIR}/description" ;;
esac
SHIM
chmod +x "${work_dir}/bin/gh"
printf '## Summary\nmine\n' > "${work_dir}/description"
: > "${work_dir}/comments"

git init --quiet -b main "${work_dir}/repo"
cd "${work_dir}/repo" || exit 1
git commit --quiet --allow-empty -m "feat: start"
base="$(git rev-parse HEAD)"
git commit --quiet --allow-empty -m "feat(all): add orders"

export PATH="${work_dir}/bin:${PATH}" SHIM_DIR="$work_dir" STEP_FOLDER="${work_dir}/steps"
export GITHUB_REPOSITORY=octo/shop PR_NUMBER=7 BASE_SHA="$base" GH_TOKEN=secret-token BRANCH=feat/orders
HEAD_SHA="$(git rev-parse HEAD)"
export HEAD_SHA

step() {
  bash "${shop}/scripts/ci/step.sh" "$@" 2>&1
}

echo "steps of the factory"
assert_eq "a good branch passes" "passed" "$(step run branch_name)"
assert_has "a bad one is an error" "::error::branch 'mine' does not match" "$(BRANCH=mine step run branch_name)"
BRANCH=mine step run branch_name > /dev/null
assert_eq "and turns the job red" "1" "$?"
assert_eq "good commits pass" "passed" "$(step run commit_lint)"
git commit --quiet --allow-empty -m "Did things"
assert_has "a bad commit is named" '"Did things"' "$(HEAD_SHA="$(git rev-parse HEAD)" step run commit_lint)"

echo "contract"
assert_has "a step never sees the token" "token=[]" "$(SAYS='{"verdict":"pass"}' step run talks)"
assert_has "a step without a verdict breaks the contract" "::error::the step talks broke its contract: it gave no verdict" "$(step run talks)"
assert_has "so does an unknown verdict" "gave no verdict" "$(SAYS='{"verdict":"maybe"}' step run talks)"
assert_has "and a write it did not declare" "it wants to write comment, which its plugin.yml does not declare" "$(VERDICT=pass PART=comment step run quiet)"
assert_eq "a step that may not block only warns" "::warning::on feat/orders" "$(step run quiet)"
step run quiet > /dev/null
assert_eq "and stays green" "0" "$?"
assert_has "a step nobody turned on does not run" "there is no step red_proof" "$(step run red_proof)"

echo "publish"
step read
SAYS='{"verdict":"pass","comment":"Hello","description":"**Look**"}' step run talks > /dev/null
step publish talks
assert_eq "the comment carries the marker of the step" "<!-- pr-talks -->" "$(head -1 "${work_dir}/posted")"
assert_has "and its text" "Hello" "$(cat "${work_dir}/posted")"
assert_eq "the block stands above the text of a person" \
  "<!-- talks:start -->|**Look**|<!-- talks:end -->||## Summary|mine" \
  "$(paste -sd '|' - < "${work_dir}/description")"
SAYS='{"verdict":"pass","description":""}' step run talks > /dev/null
step publish talks
assert_eq "an empty block goes away again" "## Summary|mine" "$(paste -sd '|' - < "${work_dir}/description")"
step is-done talks
assert_eq "a step that never spoke is not done" "1" "$?"
cp "${work_dir}/posted" "${work_dir}/comments"
step read
step is-done talks
assert_eq "one that did is" "0" "$?"

finish
