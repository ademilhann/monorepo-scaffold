#!/usr/bin/env bash

set -uo pipefail

. "$(dirname "${BASH_SOURCE[0]}")/../lib/config.sh"

export LC_ALL=C

TEST_PATHS=()
read_list TEST_PATHS '.projects[] | .path as $path | .test_paths[] | "\($path)/\(.)"'
BLOCK_START="<!-- ${BLOCK_NAME:-test-guard}:start -->"
BLOCK_END="<!-- ${BLOCK_NAME:-test-guard}:end -->"
OPEN_LIST_UP_TO=15
LIST_LIMIT=20000

test_facts() {
  awk -v file="$1" '
    function squeeze(text) { gsub(/[ \t]+/, " ", text); sub(/^ /, "", text); sub(/ $/, "", text); return text }
    function emit(kind, key, text) { printf "%s\t%s\t%s\t%s\n", kind, squeeze(key), file, squeeze(text) }
    function balance(text, opened, closed) {
      opened = gsub(/[({\[]/, "", text); closed = gsub(/[)}\]]/, "", text)
      return opened - closed
    }
    function finish_assertion() {
      if (assertion != "") emit("assertion", current, assertion)
      assertion = ""
    }
    function start_test(name) {
      if (!is_collected) return
      current = name
      emit("test", name, "")
    }
    function quoted(text, mark, position, title) {
      mark = substr(text, 1, 1)
      text = substr(text, 2)
      for (position = 1; position <= length(text); position++) {
        if (substr(text, position, 1) == "\\") { position++; continue }
        if (substr(text, position, 1) == mark) break
      }
      return substr(text, 1, position - 1)
    }
    function name_block(title) {
      if (!is_group) start_test(title)
      if (modifier != "") emit("skip", title, modifier)
      awaiting = ""
    }
    function read_title(text) {
      if (awaiting == "table") {
        if (!match(text, /[)`]\(["\047`]/)) return
        text = substr(text, RSTART + 2)
      }
      sub(/^[ \t]+/, "", text)
      if (text ~ /^["\047`]/) name_block(quoted(text))
      else if (text != "") {
        if (modifier != "" && !is_group && awaiting != "table") emit("skip", current, modifier)
        else { sub(/,.*/, "", text); name_block(text) }
        awaiting = ""
      }
    }
    function read_script_line(text, token) {
      if (awaiting != "") { read_title(text); return }
      if ($0 ~ /^(export |async |function |const |class )/) current = shared
      if (!match(text, /^(x?it|x?test|x?describe)(\.(only|skip|todo|fixme|fails|concurrent|sequential|serial|parallel|each|for|describe))*[(`]/)) return
      token = substr(text, 1, RLENGTH)
      finish_assertion()
      is_group = token ~ /describe/
      modifier = ""
      if (token ~ /^x|\.skip/) modifier = "skip"
      if (token ~ /\.only/) modifier = "only"
      if (token ~ /\.todo/) modifier = "todo"
      if (token ~ /\.fixme/) modifier = "fixme"
      if (token ~ /\.fails/) modifier = "fails"
      awaiting = token ~ /\.(each|for)[(`]$/ ? "table" : "title"
      read_title(substr(text, RLENGTH + 1))
    }
    function read_kotlin_line(text, name) {
      if (text ~ /@(Test|ParameterizedTest|RepeatedTest)([^A-Za-z]|$)/) { finish_assertion(); is_test = 1 }
      if (match(text, /@(Ignore|Disabled)/)) modifier = substr(text, RSTART + 1, RLENGTH - 1)
      if (match(text, /(^| )fun /)) {
        finish_assertion()
        name = substr(text, RSTART + RLENGTH)
        if (name ~ /^`/) name = quoted(name)
        else if (match(name, /^[A-Za-z0-9_]+/)) name = substr(name, 1, RLENGTH)
        if (is_test) start_test(name)
        else current = shared
        if (modifier != "") emit("skip", name, modifier)
        is_test = 0; modifier = ""
      } else if (match(text, /(^| )class [A-Za-z0-9_]+/)) {
        name = substr(text, RSTART, RLENGTH); sub(/.*class /, "", name)
        if (modifier != "") emit("skip", name, modifier)
        modifier = ""
      }
    }
    function read_go_line(text, name) {
      if (match(text, /^func Test[A-Za-z0-9_]*\(/)) {
        finish_assertion()
        start_test(substr(text, 6, RLENGTH - 6))
      } else if (text ~ /^func /) { finish_assertion(); current = shared }
      else if (match(text, /^t\.Skip[A-Za-z]*\(/)) emit("skip", current, substr(text, 3, RLENGTH - 3))
    }
    function read_python_line(text, name) {
      if (match(text, /^@unittest\.(skip|expectedFailure)[A-Za-z]*/)) modifier = substr(text, 11, RLENGTH - 10)
      if (match(text, /^(async )?def [A-Za-z0-9_]+/)) {
        finish_assertion()
        name = substr(text, RSTART, RLENGTH); sub(/.*def /, "", name)
        if (name ~ /^test/) start_test(name)
        else current = shared
        if (modifier != "") emit("skip", name, modifier)
        modifier = ""
      } else if (match(text, /^class [A-Za-z0-9_]+/)) {
        finish_assertion(); current = shared
        if (modifier != "") emit("skip", substr(text, 7, RLENGTH - 6), modifier)
        modifier = ""
      } else if (match(text, /^self\.skipTest\(/)) emit("skip", current, "skipTest")
    }
    function read_assertion(text) {
      if (assertion != "") {
        assertion = assertion " " text
        depth += balance(text)
      } else if (text !~ /^import / && text !~ /^(@|class |fun |private fun )/ \
        && (text ~ /(^|[^A-Za-z])(expect|assert|verify)[A-Za-z]*[(<.]/ || text ~ /^(t\.(Error|Fatal)f?\(|assert )/ \
          || text ~ /^\.(not\.|resolves\.|rejects\.)*(to|is|has|contains|does|satisfies|andExpect)[A-Z(]/)) {
        assertion = text
        depth = balance(text)
      } else return
      if (depth <= 0) finish_assertion()
    }
    BEGIN {
      shared = file; sub(/.*\//, "", shared); shared = shared " (shared code)"
      current = shared
      is_collected = file ~ /(Tests?|IT)\.kt$|\.(test|spec)\.tsx?$|_test\.go$|(^|\/)test_[^\/]*\.py$/
      emit("file", shared, "")
    }
    {
      gsub(/\t|\r/, " ")
      line = $0; sub(/^ +/, "", line)
      if (in_comment || line ~ /^\/\*/) { in_comment = line !~ /\*\//; next }
      if (line ~ /^(\/\/|#)/) next
      if (file ~ /\.kt$/) read_kotlin_line(line)
      else if (file ~ /\.go$/) read_go_line(line)
      else if (file ~ /\.py$/) read_python_line(line)
      else read_script_line(line)
      read_assertion(line)
    }
    END { finish_assertion() }
  '
}

facts_at() {
  local ref="$1" old="$2" head="$3" path
  [[ "${#TEST_PATHS[@]}" -gt 0 ]] || return 0
  git diff --name-only --no-renames "$old" "$head" -- "${TEST_PATHS[@]}" | grep -E '\.(kt|tsx?|py)$|_test\.go$' | while IFS= read -r path; do
    if git cat-file -e "${ref}:${path}" 2>/dev/null; then
      git show "${ref}:${path}" | test_facts "$path"
    fi
  done
}

lost_facts() {
  awk -F'\t' '
    function identity() { return $1 FS $2 FS $4 }
    earlier {
      here[$3 FS identity()]++
      anywhere[identity()]++
      if ($1 == "file") { files_after[$3] = 1; shared_after[$2] = 1 }
      next
    }
    { line[++total] = $0; id[total] = identity(); kind[total] = $1; key[total] = $2; file[total] = $3 }
    END {
      for (i = 1; i <= total; i++) {
        if (here[file[i] FS id[i]] > 0) { here[file[i] FS id[i]]--; anywhere[id[i]]--; kept[i] = 1 }
      }
      for (i = 1; i <= total; i++) {
        if (kept[i] || file[i] in files_after || anywhere[id[i]] <= 0) continue
        anywhere[id[i]]--
        kept[i] = 1
      }
      for (i = 1; i <= total; i++) {
        if (kind[i] == "test" && !kept[i]) lost_tests[file[i] FS key[i]] = 1
      }
      for (i = 1; i <= total; i++) {
        if (kept[i] || (kind[i] != "test" && kind[i] != "assertion")) continue
        if (kind[i] == "assertion" && (file[i] FS key[i]) in lost_tests) continue
        if (kind[i] == "assertion" && key[i] ~ / \(shared code\)$/ && !(key[i] in shared_after)) continue
        print line[i]
      }
    }
  ' earlier=1 "$2" earlier=0 "$1"
}

new_skips() {
  awk -F'\t' '
    $1 != "skip" { next }
    earlier { before[$2 FS $4]++; next }
    before[$2 FS $4] > 0 { before[$2 FS $4]--; next }
    { print }
  ' earlier=1 "$1" earlier=0 "$2"
}

markdown_list() {
  awk -F'\t' -v limit="$LIST_LIMIT" '
    function plain(text) { gsub(/\\/, "", text); gsub(/`/, "\047", text); gsub(/[<>]/, "", text); gsub(/@/, "@\342\200\213", text); return text }
    function code(text) {
      gsub(/`/, "\047", text); gsub(/<!--|-->/, "", text)
      if (length(text) > 160) text = substr(text, 1, 157) "..."
      return "`" text "`"
    }
    function put(text) {
      used += length(text) + 1
      if (used <= limit) print text
      else if (!cut) { cut = 1; print "- The list was cut here; the diff has the rest." }
    }
    function heading(text) { put(""); put(text); put("") }
    $1 == "test" { if (!($3 in names)) files[++file_count] = $3; names[$3] = names[$3] (names[$3] == "" ? "" : " · ") plain($2) }
    $1 == "skip" { skips[++skip_count] = "- `" $3 "`: " plain($2) " (" $4 ")" }
    $1 == "assertion" { assertions[++assertion_count] = "- `" $3 "`: " plain($2) ": " code($4) }
    END {
      if (file_count) heading("Deleted or renamed tests:")
      for (i = 1; i <= file_count; i++) put("- `" files[i] "`: " names[files[i]])
      if (skip_count) heading("Skipped or focused tests:")
      for (i = 1; i <= skip_count; i++) put(skips[i])
      if (assertion_count) heading("Deleted or changed expectations, as they were:")
      for (i = 1; i <= assertion_count; i++) put(assertions[i])
    }
  '
}

count_of() {
  grep -c "^$1"$'\t' "$2" || true
}

summary_of() {
  local text=""
  while [[ "$#" -gt 0 ]]; do
    [[ "$1" -gt 0 ]] && text="${text:+${text}, }$1 $2"
    shift 2
  done
  printf '%s' "$text"
}

report_changes() {
  local base="$1" head="$2" old scratch deleted skipped weakened total state=""
  old="$(git merge-base "$base" "$head")" || return 1
  scratch="$(mktemp -d)" || return 1
  facts_at "$old" "$old" "$head" > "$scratch/before"
  facts_at "$head" "$old" "$head" > "$scratch/after"
  { lost_facts "$scratch/before" "$scratch/after"; new_skips "$scratch/before" "$scratch/after"; } > "$scratch/findings"
  deleted="$(count_of test "$scratch/findings")"
  skipped="$(count_of skip "$scratch/findings")"
  weakened="$(count_of assertion "$scratch/findings")"
  total=$((deleted + skipped + weakened))
  if [[ "$total" -gt 0 ]]; then
    [[ "$total" -le "$OPEN_LIST_UP_TO" ]] && state=" open"
    echo "**Look at the tests:** $(summary_of "$deleted" 'deleted or renamed' "$skipped" 'skipped or focused' "$weakened" 'changed expectations')."
    echo
    echo "<details${state}><summary>List</summary>"
    markdown_list < "$scratch/findings"
    echo
    echo "</details>"
  fi
  rm -rf "$scratch"
}

place_report() {
  awk -v start="$BLOCK_START" -v end="$BLOCK_END" -v report_file="$1" '
    function put_block() { print start; printf "%s", report; print end; print ""; placed = 1 }
    BEGIN { while ((getline text < report_file) > 0) report = report text "\n" }
    { body[++total] = $0; bare = $0; sub(/\r$/, "", bare)
      if (bare == start && !last) first = total
      if (bare == end && first && !last) last = total
      if (bare ~ /^## /) { if (!heading) heading = total; if (!last) first = 0 } }
    END {
      if (last && body[last + 1] ~ /^\r?$/) last++
      if (report != "" && !heading) put_block()
      for (i = 1; i <= total; i++) {
        if (report != "" && i == heading && !placed) put_block()
        if (last && i >= first && i <= last) continue
        print body[i]
      }
    }
  '
}

main() {
  local command="${1:-}"
  shift || true
  case "$command" in
    report) report_changes "${1:?base ref required}" "${2:?head ref required}" ;;
    place) place_report "${1:?report file required}" ;;
    *)
      echo "usage: test-guard.sh report <base> <head> | place <report-file> < body" >&2
      return 2 ;;
  esac
}

main "$@"
