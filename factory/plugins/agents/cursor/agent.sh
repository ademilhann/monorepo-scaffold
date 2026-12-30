#!/usr/bin/env bash

cursor_ask() {
  local seconds="$1" input="$2" model
  model="$(agent_model)"
  run_with_timeout "$seconds" /dev/null agent -p --output-format text ${model:+--model "$model"} "$(cat "$input")"
}

cursor_work() {
  local input="$2" model
  model="$(agent_model)"
  agent -p --force --output-format text ${model:+--model "$model"} "$(cat "$input")"
}
