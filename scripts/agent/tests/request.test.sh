#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
. "${tests_dir}/../../ci/tests/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export GIT_CONFIG_GLOBAL="${work_dir}/gitconfig" STORE="${work_dir}/store"
git config --global user.name test
git config --global user.email test@example.com
git config --global init.defaultBranch main
mkdir -p "${work_dir}/bin" "$STORE"
cat > "${work_dir}/bin/gh" <<'SHIM'
#!/usr/bin/env bash
while [[ $# -gt 0 ]]; do
  [[ "$1" == "--dir" ]] && cp "${STORE}"/* "$2"
  shift
done
SHIM
chmod +x "${work_dir}/bin/gh"
export PATH="${work_dir}/bin:${PATH}"

request() {
  bash "${tests_dir}/../request.sh" "$@"
}

git init -q "${work_dir}/code"
cd "${work_dir}/code" || exit 1
echo one > kept.txt
echo old > gone.txt
git add -A && git commit -qm first
git update-ref refs/remotes/origin/main HEAD
result="${work_dir}/result"

echo "the order"
export GITHUB_OUTPUT="${work_dir}/output"
ORDER=$'Build it\nEOF\nfolder=/evil' request prepare "$result"
assert_eq "the folder is absolute" "folder=${result}" "$(head -1 "$GITHUB_OUTPUT")"
mark="$(sed -n '2s/^text<<//p' "$GITHUB_OUTPUT")"
assert_eq "the text cannot end itself" "$mark" "$(tail -1 "$GITHUB_OUTPUT")"
assert_has "the agent learns where to write" "The output folder of this task is ${result}" "$(cat "$GITHUB_OUTPUT")"

echo "the patch"
echo two >> kept.txt
rm gone.txt
printf '\x00\x01' > picture.bin
git add kept.txt && git commit -qm "the agent committed by itself"
request finish "$result" origin/main
for part in kept.txt gone.txt picture.bin; do
  assert_has "it holds ${part}, committed or not" "a/${part}" "$(cat "${result}/change.patch")"
done

echo "the next round"
cp "${result}/change.patch" "$STORE/"
echo '{"tool":"report_blocked"}' > "${STORE}/result.json"
git reset -q --hard origin/main && git clean -qfd
request resume 7 "$result"
assert_eq "it starts from the change so far" "one two" "$(xargs < kept.txt)"
assert_eq "a deleted file stays deleted" "no" "$([[ -e gone.txt ]] && echo yes || echo no)"
assert_eq "an old answer is not taken for a new one" "no" "$([[ -e "${result}/result.json" ]] && echo yes || echo no)"
request finish "$result" origin/main
assert_eq "the whole change is handed over again" "" "$(diff "${STORE}/change.patch" "${result}/change.patch")"

finish
