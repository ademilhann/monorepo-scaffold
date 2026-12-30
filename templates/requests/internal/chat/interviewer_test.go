package chat

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"sf-requests/internal/request"
)

type shelf struct {
	mu     sync.Mutex
	states map[string][]byte
}

func (s *shelf) Session(_ context.Context, id string) ([]byte, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.states[id], nil
}

func (s *shelf) SaveSession(_ context.Context, id string, state []byte) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.states[id] = state
	return nil
}

type library struct{}

func (library) Files(context.Context, string) ([]string, error) { return []string{"a.go", "b.go"}, nil }
func (library) Read(_ context.Context, file string) (string, error) {
	if file != "a.go" {
		return "", errors.New("there is no such file")
	}
	return "one\ntwo\nthree", nil
}
func (library) Search(context.Context, string, string) ([]string, error) { return nil, nil }

type fakeModel struct {
	mu      sync.Mutex
	answers []string
	asked   []question
}

func (f *fakeModel) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var asked question
	_ = json.NewDecoder(r.Body).Decode(&asked)
	f.asked = append(f.asked, asked)
	if len(f.answers) == 0 {
		http.Error(w, "nothing left to say", http.StatusTooManyRequests)
		return
	}
	next := f.answers[0]
	f.answers = f.answers[1:]
	_, _ = io.WriteString(w, `{"choices":[{"message":`+next+`}],"usage":{"prompt_tokens":10000,"completion_tokens":1000}}`)
}

func calling(id, name, arguments string) string {
	quoted, _ := json.Marshal(arguments)
	return `{"role":"assistant","content":null,"tool_calls":[{"id":"` + id + `","type":"function","extra_content":{"google":{"thought_signature":"sig"}},"function":{"name":"` + name + `","arguments":` + string(quoted) + `}}]}`
}

func newInterviewer(t *testing.T, sessions *shelf, limit int64, answers ...string) (*fakeModel, *Interviewer) {
	t.Helper()
	fake := &fakeModel{answers: answers}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	provider := Provider{Name: "openai", URL: server.URL, Model: "a-model", Effort: "none", Price: Price{Input: 2, Output: 10}}
	return fake, New(t.Context(), Config{Provider: provider, Key: "key", Limit: limit, Pause: time.Millisecond}, library{}, sessions)
}

func say(t *testing.T, i *Interviewer, id string, outgoing request.Outgoing, attachments ...request.Attachment) {
	t.Helper()
	if err := i.Send(t.Context(), id, outgoing, attachments); err != nil {
		t.Fatal(err)
	}
}

func settled(t *testing.T, i *Interviewer, id string) request.Feed {
	t.Helper()
	for range 400 {
		feed, err := i.Read(t.Context(), id, time.Time{})
		if err != nil {
			t.Fatal(err)
		}
		if feed.State != request.SessionRunning {
			return feed
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("the session never settled")
	return request.Feed{}
}

func started(t *testing.T, i *Interviewer) string {
	t.Helper()
	id, err := i.Start(t.Context(), "Request 1")
	if err != nil {
		t.Fatal(err)
	}
	return id
}

const askColour = `{"question":"Which colour?","options":[{"label":"Red"},{"label":"Blue"}],"recommended":0}`

func TestTheModelReadsTheCodeAsksAndGoesOnWithTheAnswer(t *testing.T) {
	sessions := &shelf{states: map[string][]byte{}}
	fake, interviewer := newInterviewer(t, sessions, 300,
		calling("c1", "read_file", `{"file":"a.go","from":2}`), calling("c2", "ask_question", askColour), `{"role":"assistant","content":"Thank you"}`)
	id := started(t, interviewer)
	say(t, interviewer, id, request.Outgoing{Text: "I want a colour"})
	feed := settled(t, interviewer, id)
	if feed.State != request.SessionWaiting || len(feed.Entries) != 1 || feed.Entries[0].Call.Name != "ask_question" || string(feed.Entries[0].Call.Input) != askColour {
		t.Fatalf("feed %+v", feed)
	}
	if feed.Cents != 6 {
		t.Errorf("two answers for 3 cents each cost %d", feed.Cents)
	}

	_, restarted := newInterviewer(t, sessions, 300)
	if again := settled(t, restarted, id); again.State != request.SessionWaiting || len(again.Entries) != 1 {
		t.Errorf("after a restart %+v", again)
	}

	say(t, interviewer, id, request.Outgoing{CallID: feed.Entries[0].ID, Text: "Red"})
	if feed = settled(t, interviewer, id); feed.State != request.SessionEnded || len(feed.Entries) != 2 || feed.Entries[1].Text != "Thank you" {
		t.Fatalf("feed %+v", feed)
	}
	last := fake.asked[len(fake.asked)-1]
	if last.Effort != "none" || len(last.Tools) != 6 {
		t.Errorf("effort %q, %d tools", last.Effort, len(last.Tools))
	}
	var roles []string
	for _, one := range last.Messages {
		roles = append(roles, one.Role)
	}
	if got := strings.Join(roles, " "); got != "system user assistant tool assistant tool" {
		t.Errorf("told the model %s", got)
	}
	if last.Messages[3].text() != "two\nthree" || last.Messages[3].ToolCallID != "c1" || last.Messages[5].text() != "Red" || last.Messages[5].ToolCallID != "c2" {
		t.Errorf("results %+v", last.Messages)
	}
	if !strings.Contains(string(last.Messages[2].ToolCalls), "thought_signature") {
		t.Error("the signature of the provider got lost")
	}
}

func TestAPictureArrivesNextToTheAnswerItBelongsTo(t *testing.T) {
	fake, interviewer := newInterviewer(t, &shelf{states: map[string][]byte{}}, 300, calling("c1", "ask_question", askColour), `{"role":"assistant","content":"I see it"}`)
	id := started(t, interviewer)
	say(t, interviewer, id, request.Outgoing{Text: "Hello"})
	call := settled(t, interviewer, id).Entries[0].ID
	say(t, interviewer, id, request.Outgoing{CallID: call, Text: "This one"}, request.Attachment{Name: "a.png", Type: "image/png", Content: []byte("x")})
	settled(t, interviewer, id)
	messages := fake.asked[1].Messages
	if result := messages[len(messages)-2]; result.Role != toolRole || result.text() != "This one" {
		t.Errorf("result %+v", result)
	}
	if picture := messages[len(messages)-1]; picture.Role != userRole || !strings.Contains(string(picture.Content), "data:image/png;base64,eA==") {
		t.Errorf("picture %s", picture.Content)
	}
	if err := interviewer.Send(t.Context(), id, request.Outgoing{Text: "Read this"}, []request.Attachment{{Type: request.PDF}}); !errors.Is(err, request.ErrAttachmentRefused) {
		t.Errorf("a PDF: got %v", err)
	}
}

func TestWrongCallsAreExplainedToTheModel(t *testing.T) {
	fake, interviewer := newInterviewer(t, &shelf{states: map[string][]byte{}}, 300,
		calling("c1", "delete_everything", `{}`), calling("c2", "ask_question", `{"question":`), calling("c3", "read_file", `{"file":"z.go"}`), `{"role":"assistant","content":"Sorry"}`)
	id := started(t, interviewer)
	say(t, interviewer, id, request.Outgoing{Text: "Hello"})
	if feed := settled(t, interviewer, id); feed.State != request.SessionEnded || len(feed.Entries) != 1 {
		t.Fatalf("feed %+v", feed)
	}
	messages := fake.asked[3].Messages
	for at, want := range map[int]string{3: unknownTool, 5: notJSON, 7: "That did not work: there is no such file"} {
		if got := messages[at].text(); got != want {
			t.Errorf("message %d: got %q", at, got)
		}
	}
}

func TestTheMoneyAndTheFailuresEndASession(t *testing.T) {
	_, poor := newInterviewer(t, &shelf{states: map[string][]byte{}}, 3, calling("c1", "list_files", `{"folder":""}`), `{"role":"assistant","content":"never"}`)
	id := started(t, poor)
	say(t, poor, id, request.Outgoing{Text: "Hello"})
	if feed := settled(t, poor, id); feed.State != request.SessionOutOfCash || feed.Cents != 3 {
		t.Errorf("feed %+v", feed)
	}
	fake, silent := newInterviewer(t, &shelf{states: map[string][]byte{}}, 300)
	id = started(t, silent)
	say(t, silent, id, request.Outgoing{Text: "Hello"})
	if feed := settled(t, silent, id); feed.State != request.SessionBroken || len(fake.asked) != maxFailures {
		t.Errorf("state %s after %d attempts", feed.State, len(fake.asked))
	}
}

func TestAnInterruptedSessionAsksNoMore(t *testing.T) {
	fake, interviewer := newInterviewer(t, &shelf{states: map[string][]byte{}}, 300, `{"role":"assistant","content":"never"}`)
	id := started(t, interviewer)
	say(t, interviewer, id, request.Outgoing{Text: "Hello"})
	if err := interviewer.Interrupt(t.Context(), id); err != nil {
		t.Fatal(err)
	}
	if feed := settled(t, interviewer, id); feed.State != request.SessionBroken || len(fake.asked) != 0 {
		t.Errorf("state %s after %d questions", feed.State, len(fake.asked))
	}
}

func TestAProviderKnowsItsModelAndItsPrice(t *testing.T) {
	openai, _ := ProviderNamed("openai")
	ollama, _ := ProviderNamed("ollama")
	if _, err := openai.With("", "", ""); err != nil {
		t.Error(err)
	}
	if own, err := openai.With("other", "https://proxy.example/v1/", "1.5/6"); err != nil || own.Model != "other" || own.URL != "https://proxy.example/v1" || own.Price != (Price{Input: 1.5, Output: 6}) {
		t.Errorf("got %+v, %v", own, err)
	}
	if _, err := ollama.With("qwen3", "", ""); err != nil {
		t.Error(err)
	}
	if _, err := openai.With("other", "", ""); !errors.Is(err, errPriceMissing) {
		t.Errorf("a model without a price: got %v", err)
	}
	if _, err := openai.With("", "", "cheap"); !errors.Is(err, errPriceBroken) {
		t.Errorf("a broken price: got %v", err)
	}
	if _, err := ollama.With("", "", ""); !errors.Is(err, errModelMissing) {
		t.Errorf("no model: got %v", err)
	}
}
