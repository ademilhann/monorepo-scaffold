package main

import (
	"strings"
	"testing"

	"sf-requests/internal/request"
)

func reading(changes map[string]string) func(string) string {
	return func(name string) string {
		if value, changed := changes[name]; changed {
			return value
		}
		switch name {
		case "PORT", "SCREENS", "TIME_ZONE", "CHAT_LIMIT_USD", "BUILD_LIMIT_USD", "MONTH_LIMIT_USD", "AI_PROVIDER", "AI_MODEL", "AI_URL", "AI_PRICE_USD":
			return ""
		}
		return "value of " + name
	}
}

func TestEveryMissingSettingIsNamed(t *testing.T) {
	_, err := readSettings(reading(map[string]string{"ANTHROPIC_API_KEY": "", "SITE_URL": ""}))
	if err == nil || !strings.Contains(err.Error(), "ANTHROPIC_API_KEY, SITE_URL") {
		t.Errorf("got %v", err)
	}
}

func TestWhatIsNotSetHasADefault(t *testing.T) {
	found, err := readSettings(reading(nil))
	if err != nil {
		t.Fatal(err)
	}
	if found.databaseURL != "value of DATABASE_URL" || found.port != "8080" || found.screens != "ui/dist" || found.limits != request.DefaultLimits() || found.zone.String() != "UTC" {
		t.Errorf("settings %+v", found)
	}
}

func TestLimitsAndTheTimeZoneCanBeSet(t *testing.T) {
	found, err := readSettings(reading(map[string]string{"MONTH_LIMIT_USD": "50", "TIME_ZONE": "Europe/Berlin", "PORT": "9000"}))
	if err != nil || found.limits.MonthCents != 5000 || found.zone.String() != "Europe/Berlin" || found.port != "9000" {
		t.Errorf("settings %+v, error %v", found, err)
	}
	for name, value := range map[string]string{"CHAT_LIMIT_USD": "a lot", "BUILD_LIMIT_USD": "-1", "TIME_ZONE": "Nowhere"} {
		if _, err := readSettings(reading(map[string]string{name: value})); err == nil || !strings.Contains(err.Error(), name) {
			t.Errorf("%s: got %v", name, err)
		}
	}
}

func TestTheCookieIsForHTTPSOnlyWhenTheSiteIs(t *testing.T) {
	for address, want := range map[string]bool{"https://requests.example": true, "http://localhost:8080": false} {
		if got := (settings{siteURL: address}).isEncrypted(); got != want {
			t.Errorf("%s: got %v", address, got)
		}
	}
}

func TestThePrivateKeyMayStandOnOneLine(t *testing.T) {
	found, err := readSettings(reading(map[string]string{"GITHUB_APP_PRIVATE_KEY": `first\nsecond`}))
	if err != nil || found.githubAppKey != "first\nsecond" {
		t.Errorf("key %q, error %v", found.githubAppKey, err)
	}
}

func TestAnotherProviderBringsItsOwnKey(t *testing.T) {
	found, err := readSettings(reading(map[string]string{"AI_PROVIDER": "openai", "ANTHROPIC_API_KEY": ""}))
	if err != nil || found.agentKey != "value of OPENAI_API_KEY" || found.model.Name != "openai" {
		t.Errorf("settings %+v, error %v", found, err)
	}
	if _, err := readSettings(reading(map[string]string{"AI_PROVIDER": "openai", "OPENAI_API_KEY": ""})); err == nil || !strings.Contains(err.Error(), "OPENAI_API_KEY") {
		t.Errorf("without its key: got %v", err)
	}
	if _, err := readSettings(reading(map[string]string{"AI_PROVIDER": "ollama", "AI_MODEL": "qwen3", "OLLAMA_API_KEY": ""})); err != nil {
		t.Errorf("Ollama needs no key: got %v", err)
	}
	if _, err := readSettings(reading(map[string]string{"AI_PROVIDER": "gpt"})); err == nil || !strings.Contains(err.Error(), "claude, openai, gemini, ollama") {
		t.Errorf("an unknown one: got %v", err)
	}
}
