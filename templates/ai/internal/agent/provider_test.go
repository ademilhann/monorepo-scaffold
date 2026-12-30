package agent

import (
	"errors"
	"strings"
	"testing"

	"sf-ai/internal/request"
)

func opened(t *testing.T, choice Choice) request.Agent {
	t.Helper()
	agent, err := New(choice)
	if err != nil {
		t.Fatal(err)
	}
	return agent
}

func TestEveryProviderHasAModelAndAnAddress(t *testing.T) {
	if claude := opened(t, Choice{Provider: "claude", Key: "key"}).(Claude); claude.model != "claude-opus-5-6" || claude.url != claudeAPI {
		t.Errorf("got %+v", claude)
	}
	for name, address := range map[string]string{
		"openai": "https://api.openai.com/v1",
		"gemini": "https://generativelanguage.googleapis.com/v1beta/openai",
	} {
		if chat := opened(t, Choice{Provider: name, Key: "key"}).(Chat); chat.model == "" || chat.url != address {
			t.Errorf("%s: got %+v", name, chat)
		}
	}
}

func TestTheChosenModelAndAddressWin(t *testing.T) {
	chat := opened(t, Choice{Provider: "ollama", Model: "qwen3", URL: "http://models:11434/v1"}).(Chat)
	if chat.model != "qwen3" || chat.url != "http://models:11434/v1" {
		t.Errorf("got %+v", chat)
	}
}

func TestWithoutAKeyTheScriptedAgentAnswers(t *testing.T) {
	for _, name := range []string{"claude", "openai", "gemini"} {
		if agent := opened(t, Choice{Provider: name}); agent != (Scripted{}) {
			t.Errorf("%s: got %T", name, agent)
		}
	}
}

func TestAChoiceThatCannotWorkIsRefused(t *testing.T) {
	if _, err := New(Choice{Provider: "ollama"}); !errors.Is(err, ErrModelMissing) {
		t.Errorf("got %v", err)
	}
	if _, err := New(Choice{Provider: "gpt"}); err == nil || !strings.Contains(err.Error(), "claude, gemini, ollama, openai") {
		t.Errorf("got %v", err)
	}
}
