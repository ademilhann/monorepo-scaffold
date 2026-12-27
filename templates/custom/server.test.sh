#!/bin/sh
set -eu
cd "$(dirname "$0")"
grep -q "Hello World" site/index.html
[ "$(cat site/_monitoring/ready)" = OK ]
echo "2 passed"
