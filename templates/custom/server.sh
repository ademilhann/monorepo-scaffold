#!/bin/sh
set -eu
cd "$(dirname "$0")"
port="${PORT:-8080}"
echo "Hello World on http://localhost:$port"
if command -v busybox > /dev/null && busybox httpd --help > /dev/null 2>&1; then
  exec busybox httpd -f -p "$port" -h site
fi
exec python3 -m http.server "$port" -d site
