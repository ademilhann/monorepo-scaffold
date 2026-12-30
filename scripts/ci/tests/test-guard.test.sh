#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../test-guard.sh"

pass_count=0
fail_count=0

assert_eq() {
  local desc="$1" expected="$2" actual="$3"
  if [[ "$expected" == "$actual" ]]; then
    pass_count=$((pass_count + 1))
    echo "  ok   $desc"
  else
    fail_count=$((fail_count + 1))
    echo "  FAIL $desc"
    echo "         expected: [$expected]"
    echo "         actual:   [$actual]"
  fi
}

fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT
export HOME="$fixture" GIT_CONFIG_NOSYSTEM=1
cd "$fixture" || exit 1
git init -q -b main .
git config user.email t@t
git config user.name t

api_test="code/sf/sf-api/src/test/kotlin/PriceTest.kt"
ui_test="code/sf/sf-ui/tests/unit/price.test.ts"
mobile_test="code/sf/sf-mobile/tests/unit/cart.test.tsx"

mkdir -p "$(dirname "$api_test")" "$(dirname "$ui_test")" "$(dirname "$mobile_test")" code/sf/sf-ui/src

cat > "$api_test" <<'KT'
class PriceTest {
    @Test
    fun `rounds the price`() {
        assertThat(price()).isEqualTo(10)
    }

    @Test
    fun keepsTheCurrency() {
        assertThat(currency())
            .isEqualTo("USD")
    }

    private fun price() = 10
}
KT

cat > "$ui_test" <<'TS'
describe("price", () => {
  it("shows the total", () => {
    expect(total()).toBe(30);
  });

  it("shows the discount", () => {
    expect(discount()).toEqual({
      rate: 25,
      total: 22.5,
    });
    expect(label()).toBe("a");
  });

  it.each([
    [1],
    [2],
  ])("accepts %s pieces", (count) => {
    expect(count).toBeGreaterThan(0);
  });

  it(
    "survives a long title",
    () => {
      expect(1).toBe(1);
    });
});
TS

cat > "$mobile_test" <<'TS'
test("adds to the cart", () => {
  expect(cart()).toHaveLength(1);
});
TS
git add -A
git commit -qm start

report() {
  bash "$script_under_test" report main HEAD
}

start_branch() {
  git checkout -q -f -B work main
}

commit_all() {
  git add -A
  git commit -qm change
}

mentions() {
  [[ "$(report)" == *"$1"* ]] && echo "yes" || echo "no"
}

echo "test-guard report"

start_branch
cat >> "$ui_test" <<'TS'
it("is new", () => {
  expect(1).toBe(1);
});
TS
commit_all
assert_eq "a pr that only adds a test has nothing to show" "" "$(report)"

start_branch
echo "export const it = 1;" > code/sf/sf-ui/src/price.ts
commit_all
assert_eq "a pr without a test change has nothing to show" "" "$(report)"

start_branch
sed -i.bak '/shows the total/,/^  });/d' "$ui_test" && rm "$ui_test.bak"
commit_all
assert_eq "a deleted test is counted" "yes" "$(mentions '1 deleted')"
assert_eq "a deleted test is named with its file" "yes" "$(mentions "- \`$ui_test\`: shows the total")"
assert_eq "the tests that stay are not named" "no" "$(mentions 'shows the discount')"

start_branch
git rm -q "$api_test" "$mobile_test"
commit_all
assert_eq "the tests of deleted kotlin and mobile files are counted" "yes" "$(mentions '3 deleted')"
assert_eq "a kotlin test with a quoted name is named" "yes" "$(mentions 'rounds the price')"
assert_eq "a kotlin test with a plain name is named" "yes" "$(mentions 'keepsTheCurrency')"

start_branch
mkdir -p code/sf/sf-ui/tests/unit/moved
git mv "$ui_test" code/sf/sf-ui/tests/unit/moved/total.test.ts
commit_all
assert_eq "a moved file is not a deletion" "" "$(report)"

start_branch
sed -i.bak '/shows the total/,/^  });/d' "$ui_test" && rm "$ui_test.bak"
printf 'it("shows the total", () => {\n  expect(total()).toBe(30);\n});\n' > code/sf/sf-ui/tests/unit/other.test.ts
commit_all
assert_eq "a new test with the same title elsewhere does not hide a deletion" "yes" "$(mentions '1 deleted')"

start_branch
git mv "$ui_test" code/sf/sf-ui/tests/unit/price.helper.ts
commit_all
assert_eq "a test file the runner no longer collects is a deletion" "yes" "$(mentions '4 deleted')"

start_branch
sed -i.bak -e 's/^describe/\/*\ndescribe/' "$ui_test" && rm "$ui_test.bak" && echo '*/' >> "$ui_test"
commit_all
assert_eq "tests inside a block comment are deleted" "yes" "$(mentions '4 deleted')"

start_branch
sed -i.bak 's/^    expect(total/    \/\/ expect(total/' "$ui_test" && rm "$ui_test.bak"
commit_all
assert_eq "a commented out expectation is shown" "yes" "$(mentions '1 changed expectations')"

start_branch
sed -i.bak 's/^  it("shows the total"/  it.skip("shows the total"/' "$ui_test" && rm "$ui_test.bak"
commit_all
assert_eq "a skipped test is shown" "yes" "$(mentions '1 skipped')"
assert_eq "a skipped test is not a deleted one" "no" "$(mentions 'deleted or renamed')"

start_branch
echo 'test.skip("comes later", () => {});' > code/sf/sf-ui/tests/unit/later.test.ts
commit_all
assert_eq "a new test that is skipped is shown" "yes" "$(mentions 'comes later (skip)')"

start_branch
sed -i.bak 's/^test(/test.only(/' "$mobile_test" && rm "$mobile_test.bak"
commit_all
assert_eq "an only is shown" "yes" "$(mentions 'adds to the cart (only)')"

start_branch
sed -i.bak 's/^describe(/describe.skip(/' "$ui_test" && rm "$ui_test.bak"
commit_all
assert_eq "a skipped group is shown" "yes" "$(mentions 'price (skip)')"

start_branch
sed -i.bak 's/^    fun keepsTheCurrency/    @Ignore\n    fun keepsTheCurrency/' "$api_test" && rm "$api_test.bak"
commit_all
assert_eq "an ignored kotlin test is shown" "yes" "$(mentions 'keepsTheCurrency (Ignore)')"

start_branch
sed -i.bak 's/^class PriceTest/@Disabled("later")\nclass PriceTest/' "$api_test" && rm "$api_test.bak"
commit_all
assert_eq "a disabled kotlin class is shown" "yes" "$(mentions 'PriceTest (Disabled)')"

start_branch
sed -i.bak 's/toBe(30)/toBeDefined()/' "$ui_test" && rm "$ui_test.bak"
commit_all
assert_eq "a changed expectation is counted" "yes" "$(mentions '1 changed expectations')"
assert_eq "a changed expectation is shown as it was" "yes" "$(mentions 'shows the total: `expect(total()).toBe(30);`')"

start_branch
sed -i.bak '/expect(label/d' "$ui_test" && rm "$ui_test.bak"
commit_all
assert_eq "a removed expectation is shown" "yes" "$(mentions 'shows the discount: `expect(label()).toBe("a");`')"

start_branch
sed -i.bak 's/total: 22.5/total: 23/' "$ui_test" && rm "$ui_test.bak"
commit_all
assert_eq "a value inside a long expectation counts" "yes" "$(mentions 'total: 22.5')"

start_branch
sed -i.bak 's/"USD"/"EUR"/' "$api_test" && rm "$api_test.bak"
commit_all
assert_eq "a changed kotlin expectation on its own line is shown" "yes" "$(mentions 'keepsTheCurrency: `.isEqualTo("USD")`')"

start_branch
sed -i.bak 's/^    expect(total/        expect(total/' "$ui_test" && rm "$ui_test.bak"
commit_all
assert_eq "an indentation change is not a weaker test" "" "$(report)"

start_branch
sed -i.bak 's/accepts %s pieces/<\/details>`## Manuel/; s/shows the total/shows it all/' "$ui_test" && rm "$ui_test.bak"
commit_all
sed -i.bak 's/<\/details>`## Manuel/gone/' "$ui_test" && rm "$ui_test.bak"
commit_all
assert_eq "a table test and a renamed test are counted" "yes" "$(mentions '2 deleted')"
git checkout -q -B hostile main
sed -i.bak 's/shows the total/<\/details>`x`/' "$ui_test" && rm "$ui_test.bak"
commit_all
git checkout -q -B work hostile
git rm -q "$ui_test"
commit_all
assert_eq "markup in a test name cannot leave the list" "/details'x'" \
  "$(bash "$script_under_test" report hostile HEAD | grep "^- \`$ui_test\`: /details" | sed 's/^- [^ ]* //; s/ · .*//')"

start_branch
mkdir -p code/sf/sf-tools/tests/unit code/sf/sf-worker/internal/price
printf 'class PriceTest(unittest.TestCase):\n    def test_price(self):\n        self.assertEqual(price(), 1)\n\n    def test_tax(self):\n        self.assertEqual(tax(), 1)\n' > code/sf/sf-tools/tests/unit/test_price.py
printf 'package price\n\nfunc TestPrice(t *testing.T) {\n\tt.Fatal("wrong price")\n}\n\nfunc TestTax(t *testing.T) {\n\tt.Fatal("wrong tax")\n}\n' > code/sf/sf-worker/internal/price/price_test.go
commit_all
git branch -f main HEAD
start_branch
printf 'class PriceTest(unittest.TestCase):\n    @unittest.skip("later")\n    def test_price(self):\n        self.assertEqual(price(), 2)\n' > code/sf/sf-tools/tests/unit/test_price.py
printf 'package price\n\nfunc TestPrice(t *testing.T) {\n\tt.Skip("later")\n\tt.Fatal("wrong price")\n}\n' > code/sf/sf-worker/internal/price/price_test.go
commit_all
assert_eq "deleted python and go tests are counted" "yes" "$(mentions '2 deleted')"
assert_eq "skipped python and go tests are counted" "yes" "$(mentions '2 skipped')"
assert_eq "a changed python expectation is counted" "yes" "$(mentions '1 changed expectations')"

echo
echo "test-guard place"

place() {
  printf '%s' "$2" > "$fixture/report.txt"
  printf '%s' "$1" | bash "$script_under_test" place "$fixture/report.txt"
}

body=$'_Requested by_\n\n## Summary\ntext\n\n## Manual steps\nNone'
with_block="$(place "$body" 'first')"
assert_eq "the block goes above the first heading" \
  $'_Requested by_\n\n<!-- test-guard:start -->\nfirst\n<!-- test-guard:end -->\n\n## Summary\ntext\n\n## Manual steps\nNone' "$with_block"
assert_eq "a second push replaces the block" "${with_block/first/second}" "$(place "$with_block" 'second')"
assert_eq "an empty report removes the block" "$body" "$(place "$with_block" '')"
assert_eq "an empty report leaves a body without a block alone" "$body" "$(place "$body" '')"
assert_eq "a body without headings gets the block on top" \
  $'<!-- test-guard:start -->\nfirst\n<!-- test-guard:end -->\n\nplain' "$(place 'plain' 'first')"
assert_eq "an opened block without an end removes nothing" $'<!-- test-guard:start -->\ntext' \
  "$(place $'<!-- test-guard:start -->\ntext' '')"
crossed=$'<!-- test-guard:start -->\nfirst\n\n## Manual steps\n- [ ] keep\n<!-- test-guard:end -->'
assert_eq "a misplaced end marker cannot take the manual steps away" "yes" \
  "$([[ "$(place "$crossed" 'second')" == *'- [ ] keep'* ]] && echo yes || echo no)"
assert_eq "a misplaced end marker does not make the block grow" "$(place "$crossed" 'second')" \
  "$(place "$(place "$crossed" 'second')" 'second')"

echo
echo "passed: $pass_count, failed: $fail_count"
[[ "$fail_count" -eq 0 ]]
