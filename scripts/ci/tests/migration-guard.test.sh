#!/usr/bin/env bash

set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export FACTORY_FILE="${tests_dir}/../../../factory/tests/fixture.yml"
script_under_test="${tests_dir}/../migration-guard.sh"

MIGRATION_GUARD_NO_MAIN=1 . "${script_under_test}"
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

fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT
cd "$fixture" || exit 1
git init -q -b main .

migrations="code/sf/sf-api/src/main/resources/db/migration"
sources="code/sf/sf-api/src/main/kotlin/com/sf/api/modules/product"

commit_all() {
  git add -A
  git -c user.name=test -c user.email=test@example.com commit -q -m "$1"
}

write() {
  mkdir -p "$(dirname "$1")"
  printf '%s\n' "$2" > "$1"
}

check_exit() {
  check_rewrites main HEAD >/dev/null 2>&1
  echo $?
}

on_branch() {
  git checkout -q main
  git branch -q -D pr 2>/dev/null
  git checkout -q -b pr
}

write "$migrations/V2__add_table.sql" "CREATE TABLE a (id BIGINT);"
write "$sources/ProductDto.kt" "@Entity
class ProductDto"
write "$sources/ProductManager.kt" "class ProductManager"
commit_all "base"

echo "check"

on_branch
write "$migrations/V3__add_column.sql" "ALTER TABLE a ADD COLUMN b TEXT;"
commit_all "add a migration"
assert_eq "a new migration passes" "0" "$(check_exit)"

on_branch
write "$migrations/V2__add_table.sql" "CREATE TABLE a (id BIGINT, c TEXT);"
commit_all "edit a migration"
assert_eq "an edited migration fails" "1" "$(check_exit)"
assert_eq "the edited migration is named" "$migrations/V2__add_table.sql" "$(rewritten_migrations main HEAD)"

on_branch
git mv "$migrations/V2__add_table.sql" "$migrations/V4__add_table.sql"
commit_all "renumber a migration"
assert_eq "a renamed migration fails" "1" "$(check_exit)"

on_branch
git rm -q "$migrations/V2__add_table.sql"
commit_all "delete a migration"
assert_eq "a deleted migration fails" "1" "$(check_exit)"

on_branch
git checkout -q main
write "$migrations/V2__add_table.sql" "CREATE TABLE a (id BIGINT, d TEXT);"
commit_all "a migration changed on main itself"
git checkout -q pr
assert_eq "a change that only main made is not the pr's" "0" "$(check_exit)"
git checkout -q main
git reset -q --hard HEAD~1

echo
echo "needs_migration_test"

on_branch
write "$sources/ProductManager.kt" "class ProductManager { fun x() = 1 }"
commit_all "plain code"
assert_eq "a change to plain code needs no migration test" "false" "$(needs_migration_test main HEAD)"

on_branch
write "$sources/ProductDto.kt" "@Entity
class ProductDto(val name: String)"
commit_all "entity change"
assert_eq "a change to an entity needs the migration test" "true" "$(needs_migration_test main HEAD)"

on_branch
write "$sources/LedgerDto.kt" "@Table(name = \"ledger\")
class LedgerDto"
commit_all "new entity"
assert_eq "a new mapped class needs the migration test" "true" "$(needs_migration_test main HEAD)"

on_branch
git rm -q "$sources/ProductDto.kt"
commit_all "drop entity"
assert_eq "a deleted entity needs the migration test" "true" "$(needs_migration_test main HEAD)"

on_branch
write "$migrations/V3__add_column.sql" "ALTER TABLE a ADD COLUMN b TEXT;"
commit_all "add a migration"
assert_eq "a new migration needs the migration test" "true" "$(needs_migration_test main HEAD)"

on_branch
write "code/sf/sf-api/src/test/resources/db/baseline/core-v1.sql" "CREATE SCHEMA core;"
commit_all "baseline"
assert_eq "a baseline change needs the migration test" "true" "$(needs_migration_test main HEAD)"

echo
echo "irreversible_statements"

statements_in() {
  on_branch
  write "$migrations/V3__change.sql" "$1"
  commit_all "change the schema"
  irreversible_statements main HEAD
}

reported() {
  printf '%s: %s' "$migrations/V3__change.sql" "$1"
}

assert_eq "dropping a table is reported" "$(reported "DROP TABLE")" "$(statements_in "DROP TABLE a;")"
assert_eq "dropping a column is reported" "$(reported "DROP COLUMN")" "$(statements_in "ALTER TABLE a DROP COLUMN b;")"
assert_eq "dropping a column without the column keyword is reported" "$(reported "DROP COLUMN")" \
  "$(statements_in "ALTER TABLE a DROP b;")"
assert_eq "dropping a column if it exists is reported" "$(reported "DROP COLUMN")" \
  "$(statements_in "ALTER TABLE a DROP COLUMN IF EXISTS b;")"
assert_eq "dropping a rule of a table passes" "" \
  "$(statements_in "ALTER TABLE a DROP CONSTRAINT IF EXISTS b, ALTER COLUMN c DROP NOT NULL, ALTER d DROP DEFAULT;")"
assert_eq "a type change without the column keyword is reported" "$(reported "ALTER COLUMN TYPE")" \
  "$(statements_in "ALTER TABLE a ALTER b TYPE INT;")"
assert_eq "a rename is reported" "$(reported "RENAME")" "$(statements_in "ALTER TABLE a RENAME COLUMN b TO c;")"
assert_eq "a column type change is reported" "$(reported "ALTER COLUMN TYPE")" \
  "$(statements_in "ALTER TABLE a ALTER COLUMN b TYPE INT;")"
assert_eq "a long form column type change is reported" "$(reported "ALTER COLUMN TYPE")" \
  "$(statements_in "ALTER TABLE a ALTER COLUMN b SET DATA TYPE INT;")"
assert_eq "a new not null rule is reported" "$(reported "SET NOT NULL")" \
  "$(statements_in "ALTER TABLE a ALTER COLUMN b SET NOT NULL;")"
assert_eq "a truncate is reported" "$(reported "TRUNCATE")" "$(statements_in "TRUNCATE a;")"
assert_eq "a required column without a default is reported" "$(reported "ADD COLUMN NOT NULL")" \
  "$(statements_in "ALTER TABLE a ADD COLUMN b INT NOT NULL;")"
assert_eq "a required column without the column keyword is reported" "$(reported "ADD COLUMN NOT NULL")" \
  "$(statements_in "ALTER TABLE a ADD b INT NOT NULL;")"
assert_eq "one required column of two without a default is reported" "$(reported "ADD COLUMN NOT NULL")" \
  "$(statements_in "ALTER TABLE a ADD COLUMN b INT NOT NULL DEFAULT 0, ADD COLUMN c INT NOT NULL;")"
assert_eq "lower case over several lines is reported" "$(reported "DROP COLUMN")" "$(statements_in "alter table a
  drop
  column b;")"
assert_eq "a required column with a default passes" "" \
  "$(statements_in "ALTER TABLE a ADD COLUMN b INT NOT NULL DEFAULT 0;")"
assert_eq "a required column with a typed default passes" "" \
  "$(statements_in "ALTER TABLE a ADD COLUMN b NUMERIC(10, 2) DEFAULT 0 NOT NULL;")"
assert_eq "widening a column to text passes" "" \
  "$(statements_in "ALTER TABLE a ALTER COLUMN b TYPE TEXT;")"
assert_eq "a new table with required columns passes" "" \
  "$(statements_in "CREATE TABLE b (id BIGINT NOT NULL, name TEXT NOT NULL);")"
assert_eq "dropping an index passes" "" "$(statements_in "DROP INDEX a_idx;")"
assert_eq "a commented out statement passes" "" "$(statements_in "-- DROP TABLE a;
SELECT 1;")"

git checkout -q main
write "$migrations/V3__old.sql" "DROP TABLE z;"
commit_all "an old drop"
on_branch
write "$sources/ProductManager.kt" "class ProductManager { fun y() = 1 }"
commit_all "plain code"
assert_eq "a migration already on main is not reported" "" "$(irreversible_statements main HEAD)"
irreversible_statements no-such-ref HEAD > /dev/null 2>&1
assert_eq "a base git cannot read is an error, not a clean answer" "1" "$?"
git checkout -q main
git reset -q --hard HEAD~1

echo
echo "main"

assert_eq "an unknown command exits with usage" "2" \
  "$(bash "$script_under_test" nope >/dev/null 2>&1; echo $?)"

echo
echo "passed: ${pass_count}  failed: ${fail_count}"
[ "$fail_count" -eq 0 ]
