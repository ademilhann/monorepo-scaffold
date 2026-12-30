package app

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func handler(t *testing.T) http.Handler {
	t.Helper()
	screens := t.TempDir()
	if err := os.WriteFile(filepath.Join(screens, "index.html"), []byte("the chat"), 0o600); err != nil {
		t.Fatal(err)
	}
	return opened(t, map[string]string{"SCREENS": screens})
}

func opened(t *testing.T, values map[string]string) App {
	t.Helper()
	app, err := Open(t.Context(), SettingsFrom(func(name string) string { return values[name] }))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.Close() })
	return app
}

func call(app http.Handler, method, path, body string) (int, string) {
	recorder := httptest.NewRecorder()
	app.ServeHTTP(recorder, httptest.NewRequest(method, path, strings.NewReader(body)))
	return recorder.Code, strings.TrimSpace(recorder.Body.String())
}

func TestAConversationIsAnsweredAndKept(t *testing.T) {
	app := handler(t)
	const path = "/api/v1/conversations/one/messages"
	status, body := call(app, http.MethodPost, path, `{"text":"hi"}`)
	if status != http.StatusOK || body != `{"role":"assistant","text":"Hello World. You wrote: hi"}` {
		t.Errorf("got %d %s", status, body)
	}
	if _, body := call(app, http.MethodGet, path, ""); strings.Count(body, "role") != 2 {
		t.Errorf("kept %s", body)
	}
}

func TestTheOtherAnswers(t *testing.T) {
	app := handler(t)
	cases := []struct {
		method, path, body string
		status             int
		answer             string
	}{
		{http.MethodGet, "/_monitoring/ready", "", http.StatusOK, "OK"},
		{http.MethodGet, "/", "", http.StatusOK, "the chat"},
		{http.MethodGet, "/api/v1/me", "", http.StatusOK, `{"name":"Guest"}`},
		{http.MethodPost, "/api/v1/conversations/one/messages", `{"text":" "}`, http.StatusBadRequest, `{"code":"message-empty"}`},
		{http.MethodPost, "/api/v1/conversations/one/messages", `no json`, http.StatusBadRequest, `{"code":"body-unreadable"}`},
	}
	for _, c := range cases {
		if status, answer := call(app, c.method, c.path, c.body); status != c.status || answer != c.answer {
			t.Errorf("%s %s: got %d %s", c.method, c.path, status, answer)
		}
	}
}

func TestADatabaseKeepsTheConversationAfterARestart(t *testing.T) {
	values := map[string]string{"DATABASE_URL": "sqlite:" + filepath.Join(t.TempDir(), "chat.db")}
	const path = "/api/v1/conversations/one/messages"
	call(opened(t, values), http.MethodPost, path, `{"text":"hi"}`)
	if _, body := call(opened(t, values), http.MethodGet, path, ""); strings.Count(body, "role") != 2 {
		t.Errorf("kept %s", body)
	}
}

func TestTheKeyBelongsToTheChosenProvider(t *testing.T) {
	values := map[string]string{"AI_PROVIDER": "openai", "OPENAI_API_KEY": "right", "ANTHROPIC_API_KEY": "wrong"}
	if chosen := SettingsFrom(func(name string) string { return values[name] }).Agent; chosen.Provider != "openai" || chosen.Key != "right" {
		t.Errorf("got %+v", chosen)
	}
	if chosen := SettingsFrom(func(string) string { return "" }).Agent; chosen.Provider != "claude" {
		t.Errorf("got %+v", chosen)
	}
}

func TestASettingThatCannotWorkStopsTheStart(t *testing.T) {
	for _, settings := range []map[string]string{{"AI_PROVIDER": "gpt"}, {"DATABASE_URL": "mongodb://host/shop"}} {
		if _, err := Open(t.Context(), SettingsFrom(func(name string) string { return settings[name] })); err == nil {
			t.Errorf("%v was accepted", settings)
		}
	}
}
