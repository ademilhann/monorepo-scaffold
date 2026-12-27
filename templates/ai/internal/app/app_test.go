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
	return Handler(Settings{Screens: screens})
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
