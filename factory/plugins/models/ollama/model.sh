#!/usr/bin/env bash

OLLAMA_FOLDER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BRIDGE_LOOKS=100
GEMINI_WINDOW=1048576

ollama_bridge_port() {
  local file="$1" look
  for ((look = 0; look < BRIDGE_LOOKS; look++)); do
    if [[ -s "$file" ]]; then
      cat "$file"
      return 0
    fi
    sleep 0.1
  done
  echo "the bridge between Gemini CLI and Ollama did not start" >&2
  return 1
}

ollama_gemini_settings() {
  jq -n --arg context "$1" --argjson window "$GEMINI_WINDOW" '{security: {auth: {selectedType: "gemini-api-key"}}}
    + (if $context == "" then {} else {model: {compressionThreshold: (($context | tonumber) / 2 / $window)}} end)'
}

ollama_connect_gemini() {
  local address="$1" name="$2" context="$3" folder port
  folder="$(mktemp -d)"
  node "${OLLAMA_FOLDER}/gemini-bridge.mjs" "$address" "$name" "$context" > "${folder}/port" &
  AGENT_HELPERS+=($!)
  port="$(ollama_bridge_port "${folder}/port")" || return 1
  mkdir "${folder}/.gemini"
  ollama_gemini_settings "$context" > "${folder}/.gemini/settings.json"
  export GOOGLE_GEMINI_BASE_URL="http://127.0.0.1:${port}" GEMINI_API_KEY="own-server"
  export GEMINI_CLI_HOME="$folder" NO_PROXY="${NO_PROXY:+${NO_PROXY},}127.0.0.1"
  export no_proxy="$NO_PROXY"
  unset GOOGLE_API_KEY GOOGLE_GENAI_USE_VERTEXAI GOOGLE_GENAI_USE_GCA
}

ollama_connect() {
  local agent="$1" address="${2%/}" name="$3" context="${4:-}"
  export MODEL_API_KEY="${MODEL_API_KEY:-ollama}"
  case "$agent" in
    claude)
      export ANTHROPIC_BASE_URL="$address" ANTHROPIC_AUTH_TOKEN="$MODEL_API_KEY"
      export ANTHROPIC_DEFAULT_OPUS_MODEL="$name" ANTHROPIC_DEFAULT_SONNET_MODEL="$name" ANTHROPIC_DEFAULT_HAIKU_MODEL="$name"
      [[ -z "$context" ]] || export CLAUDE_CODE_MAX_CONTEXT_TOKENS="$context"
      unset ANTHROPIC_API_KEY CLAUDE_CODE_OAUTH_TOKEN ;;
    codex)
      AGENT_OPTIONS=(-c 'model_provider="own_server"' -c 'model_providers.own_server.name="Own server"'
        -c "model_providers.own_server.base_url=\"${address}/v1\"" -c 'model_providers.own_server.env_key="MODEL_API_KEY"'
        -c 'model_providers.own_server.wire_api="responses"')
      [[ -z "$context" ]] || AGENT_OPTIONS+=(-c "model_context_window=${context}") ;;
    gemini) ollama_connect_gemini "$address" "$name" "$context" ;;
  esac
}
