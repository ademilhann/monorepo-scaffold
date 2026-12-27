#!/usr/bin/env bash

set -uo pipefail

MIGRATION_PATHS=(':(glob)code/**/db/migration/**')
MIGRATION_TEST_PATHS=(':(glob)code/**/db/migration/**' ':(glob)code/**/src/test/resources/db/baseline/**'
  ':(glob)code/**/src/test/kotlin/**/migration/**')
ENTITY_SOURCES=(':(glob)code/**/src/main/kotlin/**/*.kt')
MAPPING_ANNOTATION='^[[:space:]]*@(Entity|Embeddable|MappedSuperclass|Table)\b'

rewritten_migrations() {
  local base="$1" head="$2"
  git diff --name-status --no-renames "${base}...${head}" -- "${MIGRATION_PATHS[@]}" \
    | awk '$1 != "A" { print $2 }'
}

touches_mapping() {
  local base="$1" head="$2" path
  while IFS= read -r path; do
    [[ -n "$path" ]] || continue
    if grep -qE "$MAPPING_ANNOTATION" <<< "$(git show "${base}:${path}" 2> /dev/null)"; then
      return 0
    fi
    if grep -qE "$MAPPING_ANNOTATION" <<< "$(git show "${head}:${path}" 2> /dev/null)"; then
      return 0
    fi
  done < <(git diff --name-only "${base}...${head}" -- "${ENTITY_SOURCES[@]}")
  return 1
}

needs_migration_test() {
  local base="$1" head="$2"
  if [[ -n "$(git diff --name-only "${base}...${head}" -- "${MIGRATION_TEST_PATHS[@]}")" ]] \
    || touches_mapping "$base" "$head"; then
    echo "true"
  else
    echo "false"
  fi
}

check_rewrites() {
  local base="$1" head="$2" rewritten
  rewritten="$(rewritten_migrations "$base" "$head")"
  [[ -z "$rewritten" ]] && return 0
  echo "A migration already on the base branch was modified, renamed or deleted:" >&2
  printf '  %s\n' $rewritten >&2
  echo "Applied migrations are never edited; fix forward with a new version instead." >&2
  return 1
}

sql_statements() {
  sed -E 's/--.*$//' | tr '\n\t' '  ' | tr '[:lower:]' '[:upper:]' | tr ';' '\n' | sed -E 's/ +/ /g'
}

adds_required_column_without_default() {
  local statement="$1" clause
  [[ "$statement" == *"ALTER TABLE"* ]] || return 1
  while IFS= read -r clause; do
    if [[ "$clause" =~ ^(COLUMN )?.*NOT\ NULL && "$clause" != *"DEFAULT"* && "$clause" != *"GENERATED"* \
      && ! "$clause" =~ ^(CONSTRAINT|CHECK|PRIMARY|FOREIGN|UNIQUE)\  ]]; then
      return 0
    fi
  done < <(sed -E 's/ ADD /\n/g' <<< "$statement" | tail -n +2)
  return 1
}

drops_column() {
  local clause
  [[ "$1" == *"ALTER TABLE"* ]] || return 1
  while IFS= read -r clause; do
    if [[ ! "$clause" =~ ^(CONSTRAINT|DEFAULT|NOT\ NULL|EXPRESSION|IDENTITY)([\ ,]|$) ]]; then
      return 0
    fi
  done < <(sed -E 's/ DROP /\n/g' <<< "$1" | tail -n +2)
  return 1
}

irreversible_kinds() {
  local statement
  while IFS= read -r statement; do
    [[ "$statement" =~ DROP\ TABLE ]] && echo "DROP TABLE"
    drops_column "$statement" && echo "DROP COLUMN"
    [[ "$statement" =~ ALTER\ .*\ RENAME\  ]] && echo "RENAME"
    [[ "$statement" =~ ALTER\ TABLE.*\ ALTER\ (COLUMN\ )?[^\ ]+\ (SET\ DATA\ )?TYPE\  && ! "$statement" =~ TYPE\ TEXT\ ?$ ]] \
      && echo "ALTER COLUMN TYPE"
    [[ "$statement" =~ SET\ NOT\ NULL ]] && echo "SET NOT NULL"
    [[ "$statement" =~ ^\ ?TRUNCATE\  ]] && echo "TRUNCATE"
    adds_required_column_without_default "$statement" && echo "ADD COLUMN NOT NULL"
  done < <(sql_statements)
  return 0
}

irreversible_statements() {
  local base="$1" head="$2" path kind added
  added="$(git diff --name-only --diff-filter=A --no-renames "${base}...${head}" -- "${MIGRATION_PATHS[@]}")" || return 1
  while IFS= read -r path; do
    [[ -n "$path" ]] || continue
    while IFS= read -r kind; do
      printf '%s: %s\n' "$path" "$kind"
    done < <(git show "${head}:${path}" | irreversible_kinds | sort -u)
  done <<< "$added"
}

main() {
  local command="${1:-}"
  shift || true
  case "$command" in
    check) check_rewrites "${1:?base ref required}" "${2:-HEAD}" ;;
    needs-test) needs_migration_test "${1:?base ref required}" "${2:-HEAD}" ;;
    irreversible) irreversible_statements "${1:?base ref required}" "${2:-HEAD}" ;;
    *)
      echo "usage: migration-guard.sh check|irreversible <base-ref> [<head>] | needs-test <base-ref> [<head>]" >&2
      return 2 ;;
  esac
}

[ -n "${MIGRATION_GUARD_NO_MAIN:-}" ] || main "$@"
