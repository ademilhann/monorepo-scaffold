#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
. "${tests_dir}/../../ci/tests/assert.sh"

work_dir="$(mktemp -d)"
trap 'rm -rf "$work_dir"' EXIT
export GIT_CONFIG_GLOBAL="${work_dir}/gitconfig"
git config --global user.name test
git config --global user.email test@example.com
git config --global init.defaultBranch main

git init --quiet --bare "${work_dir}/origin.git"
git clone --quiet "${work_dir}/origin.git" "${work_dir}/work" 2> /dev/null
cd "${work_dir}/work" || exit 1
mkdir -p code/sf/sf-api code/sf/sf-ui code/sf/sf-worker code/sf/sf-mobile/src/infra/config
printf '<project>\n    <parent>\n        <version>4.0.0</version>\n    </parent>\n    <version>1.2.3</version>\n</project>\n' > code/sf/sf-api/pom.xml
printf '{\n  "name": "ui",\n  "adminVersion": "2.0.0",\n  "webVersion": "5.0.0"\n}\n' > code/sf/sf-ui/package.json
echo "0.1.0" > code/sf/sf-worker/VERSION
printf '{"expo":{"version":"3.0.0"}}' > code/sf/sf-mobile/app.json
printf '{"otaVersion":4}' > code/sf/sf-mobile/src/infra/config/otaVersion.json
git add -A && git commit --quiet -m "feat(sf-api): start" && git push --quiet origin main

promote() {
  git checkout --quiet main
  bash "${tests_dir}/../promote.sh" "$@"
}

pushed() {
  git show "origin/release-$1:$2"
}

echo "promote"
assert_eq "a maven project is bumped" "1.3.0" "$(promote sf-api minor)"
git fetch --quiet
assert_has "only the project version changes" "<version>4.0.0</version>" "$(pushed sf-api code/sf/sf-api/pom.xml)"
assert_has "the new version is pushed" "<version>1.3.0</version>" "$(pushed sf-api code/sf/sf-api/pom.xml)"
assert_eq "the commit names the release" "release(sf-api): 1.3.0" "$(git log -1 --format=%s origin/release-sf-api)"
assert_eq "one app of a ui is bumped" "2.0.1" "$(promote sf-ui-admin patch)"
git fetch --quiet
assert_has "the other app keeps its version" '"webVersion": "5.0.0"' "$(pushed sf-ui-admin code/sf/sf-ui/package.json)"
assert_eq "a version file is bumped" "1.0.0" "$(promote sf-worker major)"
assert_eq "an update over the air counts up" "3.0.0.5" "$(promote sf-mobile ota)"
assert_eq "a store release starts the counter again" "3.0.1" "$(promote sf-mobile patch)"
git fetch --quiet
assert_has "the counter is zero" '"otaVersion": 0' "$(pushed sf-mobile code/sf/sf-mobile/src/infra/config/otaVersion.json)"

git checkout --quiet main
echo "x" > code/sf/sf-api/a.txt
git add -A && git commit --quiet -m "feat(sf-api): add orders" && merged="$(git rev-parse HEAD)"
echo "y" > code/sf/sf-api/b.txt
git add -A && git commit --quiet -m "feat(sf-api): add later work" && git push --quiet origin main
assert_eq "a release can stop at a commit" "1.4.0" "$(CALLER_DEPLOYS=1 promote sf-api minor "$merged")"
git fetch --quiet
assert_eq "later work stays out" "code/sf/sf-api/a.txt" "$(git ls-tree -r --name-only origin/release-sf-api | grep '\.txt$')"
changelog="$(pushed sf-api doc/changelog/sf-api.md)"
assert_has "the changelog lists the change" "- feat(sf-api): add orders" "$changelog"
assert_has "older releases stay in it" "## 1.3.0" "$changelog"
assert_has "a caller that deploys starts no second run" "[skip ci]" "$(git log -1 --format=%b origin/release-sf-api)"
promote sf-nothing patch > /dev/null 2>&1
assert_eq "an unknown unit is refused" "2" "$?"

finish
