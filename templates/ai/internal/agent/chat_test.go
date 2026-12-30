package agent

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"sf-ai/internal/request"
)

func chatAnswering(t *testing.T, status int, body string, seen any) Chat {
	t.Helper()
	return NewChat("OpenAI", answering(t, status, body, seen), "key", "a-model")
}

func TestAChatSendsThePromptAndTheHistory(t *testing.T) {
	var seen chatRequest
	body := `{"choices":[{"finish_reason":"stop","message":{"role":"assistant","content":"Hello World"}}]}`
	answer, err := chatAnswering(t, http.StatusOK, body, &seen).Answer(t.Context(), history)
	if err != nil || answer != "Hello World" {
		t.Errorf("got %q, %v", answer, err)
	}
	if seen.Model != "a-model" || len(seen.Messages) != 2 {
		t.Fatalf("sent %+v", seen)
	}
	if seen.Messages[0] != (chatMessage{Role: systemRole, Content: chatPrompt}) || seen.Messages[1] != (chatMessage{Role: string(request.Person), Content: "hi"}) {
		t.Errorf("sent %+v", seen.Messages)
	}
}

func TestAChatThatRefusesOrBreaksIsAFailure(t *testing.T) {
	for _, body := range []string{
		`{"choices":[{"finish_reason":"content_filter","message":{}}]}`,
		`{"choices":[{"finish_reason":"stop","message":{"refusal":"I cannot help with that"}}]}`,
	} {
		if _, err := chatAnswering(t, http.StatusOK, body, nil).Answer(t.Context(), history); !errors.Is(err, ErrRefused) {
			t.Errorf("%s: got %v", body, err)
		}
	}
	for status, body := range map[int]string{http.StatusTooManyRequests: "", http.StatusOK: `{"choices":[]}`} {
		if _, err := chatAnswering(t, status, body, nil).Answer(t.Context(), history); err == nil {
			t.Errorf("status %d with %q was hidden", status, body)
		}
	}
}

func TestOnlyAChatWithAKeySendsIt(t *testing.T) {
	for key, want := range map[string]string{"": "", "secret": "Bearer secret"} {
		var path, header string
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			path, header = r.URL.Path, r.Header.Get("Authorization")
			_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"Hi"}}]}`))
		}))
		t.Cleanup(server.Close)
		if _, err := NewChat("Ollama", server.URL+"/v1/", key, "a-model").Answer(t.Context(), history); err != nil {
			t.Fatal(err)
		}
		if header != want || path != "/v1/chat/completions" {
			t.Errorf("sent %q to %q", header, path)
		}
	}
}
