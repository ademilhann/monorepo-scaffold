package agent

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"sf-ai/internal/request"
)

var history = []request.Message{{Role: request.Person, Text: "hi"}}

func answering(t *testing.T, status int, body string, seen any) string {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if seen != nil {
			if err := json.NewDecoder(r.Body).Decode(seen); err != nil {
				t.Error(err)
			}
		}
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(server.Close)
	return server.URL
}

func claudeAnswering(t *testing.T, status int, body string, seen any) Claude {
	t.Helper()
	return NewClaude(answering(t, status, body, seen), "key", "a-model")
}

func TestTheScriptedAgentGreets(t *testing.T) {
	answer, err := Scripted{}.Answer(t.Context(), history)
	if err != nil || answer != "Hello World. You wrote: hi" {
		t.Errorf("got %q, %v", answer, err)
	}
}

func TestOnlyTheTextOfAnAnswerIsKept(t *testing.T) {
	var seen claudeRequest
	body := `{"stop_reason":"end_turn","content":[{"type":"thinking"},{"type":"text","text":"Hello "},{"type":"text","text":"World"}]}`
	answer, err := claudeAnswering(t, http.StatusOK, body, &seen).Answer(t.Context(), history)
	if err != nil || answer != "Hello World" {
		t.Errorf("got %q, %v", answer, err)
	}
	if seen.Model != "a-model" || len(seen.Messages) != 1 || seen.Messages[0].Content != "hi" {
		t.Errorf("sent %+v", seen)
	}
}

func TestARefusalAndAnErrorAreFailures(t *testing.T) {
	refusing := claudeAnswering(t, http.StatusOK, `{"stop_reason":"refusal","content":[]}`, nil)
	if _, err := refusing.Answer(t.Context(), history); !errors.Is(err, ErrRefused) {
		t.Errorf("got %v", err)
	}
	if _, err := claudeAnswering(t, http.StatusTooManyRequests, "", nil).Answer(t.Context(), history); err == nil {
		t.Error("an error status was hidden")
	}
}
