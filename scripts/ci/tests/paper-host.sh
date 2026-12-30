#!/usr/bin/env bash

install_paper_host() {
  local shop="$1" folder
  folder="${shop}/factory/plugins/hosts/paper"
  mkdir -p "$folder"
  printf 'contract: 1\nkind: host\nname: paper\ntitle: Paper\n' > "${folder}/plugin.yml"
  echo 'export const filesOf = () => [];' > "${folder}/files.mjs"
  echo 'export const tokenChecks = {};' > "${folder}/setup.mjs"
  cat > "${folder}/host.sh" <<'HOST'
note() { echo "$*" >> "${PAPER}/calls"; }
paper_pull() { cat "${PAPER}/pull.json"; }
paper_reviews() { cat "${PAPER}/reviews.json"; }
paper_files() { cat "${PAPER}/files.json"; }
paper_checks() { cat "${PAPER}/checks.json"; }
paper_commits() { cat "${PAPER}/commits.txt"; }
paper_message_of() { cat "${PAPER}/message.txt"; }
paper_pull_name() { echo "#$1"; }
paper_head_ref() { echo "refs/heads/${PAPER_BRANCH}"; }
paper_comment() { note "comment $1"; cat "$2" >> "${PAPER}/comments"; }
paper_comments() { cat "${PAPER}/comments"; }
paper_describe() { note "describe $1"; }
paper_labels() { cat "${PAPER}/labels-$1" 2> /dev/null || true; }
paper_label() { note "label $1 $2"; }
paper_unlabel() { note "unlabel $1 $2"; }
paper_merge() { note "merge $1 $2"; [[ ! -f "${PAPER}/conflict" ]]; }
paper_record() { note "record $2 $3 $4"; }
paper_recorded() { cat "${PAPER}/recorded.txt"; }
paper_locks() { cat "${PAPER}/locks.json"; }
paper_open_lock() { note "open_lock $2"; cp "$3" "${PAPER}/lock.md"; echo '{"number": 31, "url": "https://paper/31"}'; }
paper_comment_lock() { note "comment_lock $1"; cat "$2" >> "${PAPER}/comments"; }
paper_pull_of_branch() { cat "${PAPER}/pull-of-branch" 2> /dev/null || true; }
paper_open_pull() { note "open_pull $1 $2"; cp "$3" "${PAPER}/revert.md"; echo "https://paper/pull/32"; }
paper_start_release() { note "start_release $1 $2"; }
paper_run_url() { echo "https://paper/run"; }
HOST
  sed -i.bak 's/^repository: {/repository: { host: paper,/' "${shop}/factory.yml"
}
