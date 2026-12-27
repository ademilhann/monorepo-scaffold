#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "$0")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../flow-paths.sh"
passed=0
failed=0

assert_needed() {
  local name="$1" expected="$2" risk="$3" skip_tests="$4" skip_e2e="$5" actual
  shift 5
  actual="$(printf '%s\n' "$@" | bash "$script_under_test" needed "$risk" "$skip_tests" "$skip_e2e" 2> /dev/null)"
  if [[ "$expected" == "$actual" ]]; then
    passed=$((passed + 1))
    echo "  ok   ${name}"
  else
    failed=$((failed + 1))
    echo "  FAIL ${name}"
    echo "         expected: [${expected}]"
    echo "         actual:   [${actual}]"
  fi
}

ORDER="code/ms/ms-api/src/main/kotlin/com/ms/api/modules/order/OrderFactory.kt"
UI="code/ms/ms-ui/src"

assert_needed "a risky api change runs the flows" true high false false "$ORDER"
assert_needed "a low risk api change does not" false low false false "$ORDER"
assert_needed "skip-tests skips the flows" false high true false "$ORDER"
assert_needed "skip-e2e skips the flows" false high false true "$ORDER"
assert_needed "a risky shared ui change runs the flows" true high false false "$UI/common/usecase/cart/CartUseCase.ts"
assert_needed "a risky web change runs the flows" true high false false "$UI/ui/web/pages/cart/CartPage.tsx"
assert_needed "a risky admin change runs the flows" true high false false "$UI/ui/admin/pages/order/core/OrderPage.tsx"
assert_needed "the audio site has no flow" false high false false "$UI/ui/audio/App.tsx"
assert_needed "a style change alone does not" false high false false "$UI/ui/web/pages/cart/cart.scss"
assert_needed "an image change alone does not" false high false false "$UI/ui/web/pages/cart/empty.png"
assert_needed "a unit test change alone does not" false high false false "code/ms/ms-ui/tests/unit/cart/CartPage.test.tsx"
assert_needed "a workflow change alone does not" false high false false ".github/workflows/pr-check.yml"
assert_needed "a mobile change alone does not" false high false false "code/ms/ms-mobile/src/cart/Cart.tsx"
assert_needed "a dependency change runs the flows" true high false false "code/ms/ms-ui/package-lock.json"
assert_needed "an api build change runs the flows" true high false false "code/ms/ms-api/pom.xml"
assert_needed "a change to how the flows start runs the flows" true high false false "code/ms/ms-ui/Makefile"
assert_needed "a change to how the api starts runs the flows" true high false false "code/ms/ms-api/Makefile"
assert_needed "a change to the page shell runs the flows" true high false false "code/ms/ms-ui/index.html"
assert_needed "a change to the test database runs the flows" true high false false \
  "code/ms/ms-api/src/test/kotlin/com/ms/api/test/journey/base/testcontainers/TestcontainersConfig.kt"
assert_needed "a change to a flow runs the flows" true high false false "code/ms/ms-ui/tests/e2e/flows/tests/cart.spec.ts"
assert_needed "one product file among others is enough" true high false false "doc/a.md" "$UI/ui/web/a.scss" "$ORDER"
assert_needed "no changed file needs no flow" false high false false ""

echo
echo "passed: ${passed}  failed: ${failed}"
[[ "$failed" -eq 0 ]]
