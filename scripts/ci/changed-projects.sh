#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

changed="$(cat)"
projects="$(factory --arg changed "$changed" '
  ($changed | split("\n")) as $paths
  | .projects as $all
  | [$all[] | . as $project
      | ([$all[] | select(.name == $project.shares_with) | .path][0] // "") as $shared
      | select(any($paths[]; startswith($project.path + "/")
          or ($shared != "" and startswith($shared + "/src/common/"))))
      | {name, path, shares_with: $shared}] | tojson')" || exit 1

echo "projects=${projects}"
if [[ "$projects" == "[]" ]]; then
  echo "has_projects=false"
else
  echo "has_projects=true"
fi
