#!/bin/sh

wanted=""
for tool in bash curl git jq make tar; do
  command -v "$tool" > /dev/null || wanted="$wanted $tool"
done
if command -v apk > /dev/null; then
  command -v node > /dev/null || wanted="$wanted nodejs"
  # shellcheck disable=SC2086
  [ -z "$wanted" ] || apk add --quiet --no-cache $wanted
elif [ -n "$wanted" ]; then
  apt-get update -qq
  # shellcheck disable=SC2086
  apt-get install -y -qq --no-install-recommends $wanted ca-certificates > /dev/null
fi

if ! command -v node > /dev/null; then
  node_release="https://nodejs.org/dist/latest-v$(cut -d. -f1 "$CI_PROJECT_DIR/$NODE_VERSION_FILE" | tr -d v).x"
  case "$(uname -m)" in aarch64 | arm64) node_kind=linux-arm64 ;; *) node_kind=linux-x64 ;; esac
  curl -fsSL "$node_release/SHASUMS256.txt" | grep "$node_kind.tar.gz" > /tmp/node.sum
  node_archive="$(awk '{ print $2 }' /tmp/node.sum)"
  (cd /tmp && curl -fsSLO "$node_release/$node_archive" && sha256sum -c --quiet node.sum)
  mkdir -p /opt/node && tar -xzf "/tmp/$node_archive" -C /opt/node --strip-components=1
  export PATH="/opt/node/bin:$PATH"
fi

export RUNNER_TEMP="${RUNNER_TEMP:-/tmp/factory}"
mkdir -p "$RUNNER_TEMP" .factory
git config --global --add safe.directory "$CI_PROJECT_DIR"
git config --global user.name "${GITLAB_USER_NAME:-factory}"
git config --global user.email "${GITLAB_USER_EMAIL:-factory@localhost}"
