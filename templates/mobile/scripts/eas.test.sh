#!/usr/bin/env bash
set -uo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
pass=0
fail=0

mkdir -p "$tmp/app/scripts" "$tmp/bin"
cp "$here/eas.sh" "$tmp/app/scripts/"
printf 'echo prechecked; exit "${PRECHECK_EXIT:-0}"\n' > "$tmp/app/scripts/ota-precheck.sh"
printf 'exit 0\n' > "$tmp/app/scripts/ota-verify-bundle.sh"
printf '#!/usr/bin/env bash\necho abc1234\n' > "$tmp/bin/git"
cat > "$tmp/bin/npx" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$CALLS"
[[ -z "${FAIL_ON:-}" || "$*" != *"$FAIL_ON"* ]] || exit 1
echo "$ANSWER"
STUB
chmod +x "$tmp/bin/"*

run() {
  : > "$tmp/calls"
  : > "$tmp/output"
  env PATH="$tmp/bin:$PATH" CALLS="$tmp/calls" GITHUB_OUTPUT="$tmp/output" ANSWER="${ANSWER:-}" "${@:2}" \
    bash "$tmp/app/scripts/eas.sh" "$1" > "$tmp/log" 2>&1
  code=$?
}

check() {
  local name="$1" expected="$2" file="$3" text="$4"
  if [[ "$code" == "$expected" ]] && /usr/bin/env grep -qF -- "$text" "$tmp/$file"; then
    echo "PASS  $name"
    pass=$((pass + 1))
  else
    echo "FAIL  $name (exit $code)"
    sed 's/^/      | /' "$tmp/log" "$tmp/calls"
    fail=$((fail + 1))
  fi
}

ANSWER='[{"id":"b1","status":"FINISHED"}]' run build CHANNEL=preview
check "a finished build prints its id" 0 output "build_id=b1"
ANSWER='[{"id":"b1","status":"ERRORED"}]' run build
check "a failed build fails" 1 log "did not finish"
run submit
check "submit needs a build id" 1 log "needs BUILD_ID"
run submit BUILD_ID=b1
check "submit sends exactly that build" 0 calls "--id b1"
run store
check "a store build submits itself" 0 calls "--auto-submit"
ANSWER='[{"group":"g1"},{"group":"g1"},{"group":"g2"}]' run update CHANNEL=production ROLLOUT=10
check "an update prints each group once" 0 output "group=g1 g2"
check "an update starts with a share of the devices" 0 calls "--rollout-percentage 10"
ANSWER='[]' run update
check "an update without a group fails" 1 log "no update group"
run update PRECHECK_EXIT=3
check "an update that reaches nobody stops the run" 3 log "prechecked"
[[ ! -s "$tmp/calls" ]] || code=published
check "and is not published" 3 log "prechecked"
run promote UPDATE_GROUPS="g1 g2"
check "promote opens every group" 0 calls "update:edit g2 --rollout-percentage 100"
run revert UPDATE_GROUPS="g1 g2" FAIL_ON="group g1"
check "one failed group does not stop the others" 1 calls "--group g2"
run promote
check "promote needs groups" 1 log "needs UPDATE_GROUPS"
run rollback RUNTIME_VERSION=short
check "rollback needs a full hash" 1 log "40 character hash"
run nothing
check "an unknown operation fails" 1 log "unknown operation"

echo
echo "$pass passed, $fail failed"
[[ "$fail" -eq 0 ]]
