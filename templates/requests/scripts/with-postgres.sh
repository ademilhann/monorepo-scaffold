#!/usr/bin/env bash

set -euo pipefail

IMAGE="${POSTGRES_IMAGE:-postgres:18-alpine}"
READY_ATTEMPTS=60

if [[ -n "${TEST_DATABASE_URL:-}" ]]; then
  export DATABASE_URL="$TEST_DATABASE_URL"
  exec "$@"
fi

container="$(docker run -d --rm -e POSTGRES_PASSWORD=test -p 127.0.0.1::5432 "$IMAGE")"
trap 'docker stop --time 1 "$container" >/dev/null' EXIT

is_ready() {
  docker exec "$container" pg_isready -q -h 127.0.0.1 -U postgres
}

for ((attempt = 1; attempt <= READY_ATTEMPTS; attempt++)); do
  is_ready && break
  sleep 0.5
done
is_ready

address="$(docker port "$container" 5432/tcp | head -1)"
export TEST_DATABASE_URL="postgres://postgres:test@${address}/postgres"
export DATABASE_URL="$TEST_DATABASE_URL"
"$@"
