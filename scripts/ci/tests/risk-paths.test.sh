#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../risk-paths.sh"

RISK_PATHS_NO_MAIN=1 . "${script_under_test}"
set +e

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

level_of() {
  printf '%s\n' "$@" | risk_level
}

high() {
  assert_eq "$1" "high" "$(level_of "${@:2}")"
}

low() {
  assert_eq "$1" "low" "$(level_of "${@:2}")"
}

echo "risk_level: auth"

high "sf-api iam code is high" \
  code/sf/sf-api/src/main/kotlin/com/sf/api/iam/acl/auth/AuthFilter.kt
high "sf-ui auth datastore is high" \
  code/sf/sf-ui/src/common/infra/datastore/auth/AuthDataStore.ts
high "sf-ui auth usecase is high" \
  code/sf/sf-ui/src/common/domain/usecase/public/auth/LoginUseCase.ts
high "sf-mobile auth feature is high" \
  code/sf/sf-mobile/src/ui/features/auth/LoginScreen.tsx

echo
echo "risk_level: migrations"

high "a flyway migration is high" \
  code/sf/sf-api/src/main/resources/db/migration/V42__add_column.sql

echo
echo "risk_level: cart and order"

high "sf-api cart module is high" \
  code/sf/sf-api/src/main/kotlin/com/sf/api/modules/cart/domain/Cart.kt
high "sf-api order module is high" \
  code/sf/sf-api/src/main/kotlin/com/sf/api/modules/order/OrderUserManager.kt
high "web cart page is high" \
  code/sf/sf-ui/src/ui/web/pages/cart/CartPage.tsx
high "admin order page is high" \
  code/sf/sf-ui/src/ui/admin/pages/order/OrderList.tsx
high "shop cart viewmodel is high" \
  code/sf/sf-ui/src/common/ui/viewmodel/web/cart/CartViewModel.ts
high "mobile order route is high" \
  "code/sf/sf-mobile/app/(app)/order/index.tsx"

echo
echo "risk_level: deployment and ci"

high "a k8s manifest is high" k8s/sf/sf-api/deployment.yml
high "a workflow is high" .github/workflows/release-on-approve.yml
high "a composite action is high" .github/actions/k8s-smoke/action.yml
high "the release gate script is high" scripts/ci/release-gate.sh

echo
echo "risk_level: files that define a gate"

high "the pre-commit hook is high" .githooks/pre-commit
high "the commitlint config is high" .githooks/commitlint.config.cjs
high "the protect-files guard is high" scripts/security/protect-files.sh
high "the gitleaks config is high" scripts/security/gitleaks.toml
high "a security script test is high" scripts/security/tests/gitleaks-rules.test.sh
high "the mcp config is high" .mcp.json
high "the claude settings are high" .claude/settings.json
high "the local claude settings are high" .claude/settings.local.json
high "the factory configuration is high" factory.yml
high "a codex hook file is high" .codex/hooks.json
high "the root makefile is high" Makefile
high "a project makefile is high" code/sf/sf-api/Makefile
high "a nested project makefile is high" code/other/app/app-ui/Makefile
high "a test-changed runner is high" code/sf/sf-ui/scripts/test-changed.mjs
high "the sf-ui eslint config is high" code/sf/sf-ui/eslint.config.mjs
high "the sf-mobile eslint config is high" code/sf/sf-mobile/eslint.config.mjs
high "a nested project eslint config is high" code/other/app/app-ui/eslint.config.mjs
high "the sf-api architecture test is high" \
  code/sf/sf-api/src/test/kotlin/com/sf/api/test/arch/ArchitectureTest.kt

echo
echo "risk_level: low"

low "a product screen is low" code/sf/sf-ui/src/ui/web/pages/product/ProductPage.tsx
low "a sf-api product module is low" \
  code/sf/sf-api/src/main/kotlin/com/sf/api/modules/product/ProductManager.kt
low "a doc is low" doc/superpowers/plans/2026-11-04-pr-risk-label.md
low "the pr template is low" .github/pull_request_template.md
low "an agent definition is low" .claude/agents/sf-release.md
low "a skill is low" .claude/skills/monorepo-ci-cd/SKILL.md
low "a bootstrap readme is low" doc/README.md
low "a makefile lookalike is low" doc/Makefile.md
low "another sf-api arch file is low" \
  code/sf/sf-api/src/test/kotlin/com/sf/api/test/arch/LayerNames.kt
low "a review script is low" scripts/review/ai-review.sh
low "an order word outside a folder is low" \
  code/sf/sf-ui/src/common/domain/model/product/sortOrder.ts
low "an empty change list is low"

echo
echo "risk_level: tests never raise the level"

low "a sf-api order unit test is low" \
  code/sf/sf-api/src/test/kotlin/com/sf/api/test/unit/modules/order/OrderTest.kt
low "a sf-ui cart unit test is low" \
  code/sf/sf-ui/tests/unit/ui/web/cart/CartPage.test.tsx
low "a mobile auth test is low" code/sf/sf-mobile/tests/unit/auth/Login.test.ts
low "a colocated cart spec is low" code/sf/sf-ui/src/common/domain/rules/cart/total.spec.ts
low "a ci script test is low" scripts/ci/tests/release-gate.test.sh

echo
echo "risk_level: one critical path is enough"

high "a mixed change is high" \
  doc/a.md code/sf/sf-ui/src/ui/web/pages/product/ProductPage.tsx k8s/sf/sf-ingress.yml

echo
echo "risk_label"

assert_eq "a critical change gets risk:high" "risk:high" \
  "$(printf '%s\n' k8s/a.yml | risk_label)"
assert_eq "any other change gets risk:low" "risk:low" \
  "$(printf '%s\n' doc/a.md | risk_label)"

echo
echo "critical_paths"

assert_eq "only the critical paths are listed" \
  "$(printf '%s\n' k8s/a.yml .github/workflows/b.yml)" \
  "$(printf '%s\n' doc/a.md k8s/a.yml code/sf/sf-ui/tests/unit/cart/x.test.ts .github/workflows/b.yml | critical_paths)"

echo
echo "main"

assert_eq "an unknown command exits with usage" "2" \
  "$(bash "$script_under_test" nope < /dev/null 2>/dev/null; echo $?)"

echo
echo "passed: ${pass_count}  failed: ${fail_count}"
[ "$fail_count" -eq 0 ]
