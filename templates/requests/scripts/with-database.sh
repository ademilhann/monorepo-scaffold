#!/usr/bin/env bash

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
READY_ATTEMPTS=120
SQLITE="sqlite:"

DATABASE=postgres
[[ ! -f "${HERE}/database.env" ]] || . "${HERE}/database.env"

container=""
folder=""

clean_up() {
  [[ -z "$container" ]] || docker stop --time 1 "$container" > /dev/null
  [[ -z "$folder" ]] || rm -rf "$folder"
}
trap clean_up EXIT

start() {
  local port="$1"
  shift
  container="$(docker run -d --rm -p "127.0.0.1::${port}" "$@")"
  address="$(docker port "$container" "${port}/tcp" | head -1)"
}

wait_until() {
  local attempt
  for ((attempt = 1; attempt <= READY_ATTEMPTS; attempt++)); do
    ! "$@" > /dev/null 2>&1 || return 0
    sleep 0.5
  done
  echo "The test database did not start: ${DATABASE}" >&2
  return 1
}

start_postgres() {
  start 5432 -e POSTGRES_PASSWORD=test "${POSTGRES_IMAGE:-postgres:18-alpine}"
  wait_until docker exec "$container" pg_isready -q -h 127.0.0.1 -U postgres
  TEST_DATABASE_URL="postgres://postgres:test@${address}/postgres"
}

start_mysql() {
  start 3306 -e MYSQL_ROOT_PASSWORD=test -e MYSQL_DATABASE=test "${MYSQL_IMAGE:-mysql:9}"
  wait_until docker exec "$container" mysql -h 127.0.0.1 -uroot -ptest -e "select 1"
  TEST_DATABASE_URL="mysql://root:test@${address}/test"
}

start_sqlite() {
  TEST_DATABASE_URL="$SQLITE"
}

[[ -n "${TEST_DATABASE_URL:-}" ]] || "start_${DATABASE}"

DATABASE_URL="$TEST_DATABASE_URL"
if [[ "$TEST_DATABASE_URL" == "$SQLITE" ]]; then
  folder="$(mktemp -d)"
  DATABASE_URL="${SQLITE}${folder}/portal.db"
fi
export TEST_DATABASE_URL DATABASE_URL
"$@"
