#!/usr/bin/env bash

pass_count=0
fail_count=0

assert_eq() {
  local description="$1" expected="$2" actual="$3"
  if [[ "$expected" == "$actual" ]]; then
    pass_count=$((pass_count + 1))
    echo "  ok   $description"
  else
    fail_count=$((fail_count + 1))
    echo "  FAIL $description"
    echo "         expected: [$expected]"
    echo "         actual:   [$actual]"
  fi
}

assert_has() {
  local description="$1" expected="$2" actual="$3"
  if grep -qF -- "$expected" <<< "$actual"; then
    assert_eq "$description" yes yes
  else
    assert_eq "$description" "$expected" "$actual"
  fi
}

assert_lacks() {
  local description="$1" unexpected="$2" actual="$3"
  if grep -qF -- "$unexpected" <<< "$actual"; then
    assert_eq "$description" "nothing like: $unexpected" "$actual"
  else
    assert_eq "$description" yes yes
  fi
}

finish() {
  echo
  echo "passed: ${pass_count}  failed: ${fail_count}"
  [[ "$fail_count" -eq 0 ]]
}
