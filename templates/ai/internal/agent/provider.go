package agent

import (
	"cmp"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"

	"sf-ai/internal/request"
)

const DefaultProvider = "claude"

var ErrModelMissing = errors.New("AI_MODEL is empty: name a model that your Ollama server has")

type Choice struct {
	Provider string
	Key      string
	Model    string
	URL      string
}

type provider struct {
	keyName string
	model   string
	url     string
	keyless bool
	open    func(Choice) request.Agent
}

var providers = map[string]provider{
	"claude": {keyName: "ANTHROPIC_API_KEY", model: "claude-opus-5-6", url: claudeAPI, open: func(c Choice) request.Agent { return NewClaude(c.URL, c.Key, c.Model) }},
	"openai": {keyName: "OPENAI_API_KEY", model: "gpt-6.2-sol", url: "https://api.openai.com/v1", open: chatOf("OpenAI")},
	"gemini": {keyName: "GEMINI_API_KEY", model: "gemini-3.8-flash", url: "https://generativelanguage.googleapis.com/v1beta/openai", open: chatOf("Gemini")},
	"ollama": {keyName: "OLLAMA_API_KEY", url: "http://localhost:11434/v1", keyless: true, open: chatOf("Ollama")},
}

func chatOf(name string) func(Choice) request.Agent {
	return func(c Choice) request.Agent { return NewChat(name, c.URL, c.Key, c.Model) }
}

func KeyName(name string) string {
	return providers[name].keyName
}

func New(choice Choice) (request.Agent, error) {
	chosen, known := providers[choice.Provider]
	if !known {
		return nil, fmt.Errorf("AI_PROVIDER is %q, but it has to be one of %s", choice.Provider, strings.Join(slices.Sorted(maps.Keys(providers)), ", "))
	}
	if choice.Key == "" && !chosen.keyless {
		return Scripted{}, nil
	}
	choice.Model = cmp.Or(choice.Model, chosen.model)
	choice.URL = cmp.Or(choice.URL, chosen.url)
	if choice.Model == "" {
		return nil, ErrModelMissing
	}
	return chosen.open(choice), nil
}
