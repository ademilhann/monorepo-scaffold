package agent

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2/option"

	"ms-requests/internal/request"
)

type platform struct {
	t         *testing.T
	calls     []string
	bodies    map[string][]string
	responses map[string]string
}

func (p *platform) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	call := r.Method + " " + r.URL.Path
	p.calls = append(p.calls, call)
	p.bodies[call] = append(p.bodies[call], string(body))
	if r.URL.Query().Get("order") == "desc" {
		call += " newest"
	}
	response, known := p.responses[call]
	if !known {
		p.t.Errorf("unexpected call %s", call)
		http.Error(w, "{}", http.StatusTeapot)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	io.WriteString(w, response)
}

type memoryRegistry map[string][2]string

func (m memoryRegistry) AgentSetup(_ context.Context, name string) (string, string, error) {
	return m[name][0], m[name][1], nil
}

func (m memoryRegistry) SaveAgentSetup(_ context.Context, name, id, fingerprint string) error {
	m[name] = [2]string{id, fingerprint}
	return nil
}

type fixedToken string

func (f fixedToken) ReadToken(context.Context) (string, error) { return string(f), nil }

func newPlatform(t *testing.T, registry memoryRegistry, responses map[string]string) (*platform, *Client) {
	fake := &platform{t: t, bodies: map[string][]string{}, responses: map[string]string{
		"POST /v1/environments": `{"id":"env_1","type":"environment"}`,
		"POST /v1/agents":       `{"id":"agent_1","type":"agent"}`,
		"POST /v1/sessions":     `{"id":"sesn_1","type":"session"}`,
	}}
	for call, response := range responses {
		fake.responses[call] = response
	}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	config := Config{APIKey: "key", RepositoryURL: "https://github.com/owner/repo", Branch: "main", Limits: request.Limits{ChatCents: 300, BuildCents: 2000}}
	return fake, NewClient(config, registry, fixedToken("read-token"), option.WithBaseURL(server.URL), option.WithMaxRetries(0))
}

func TestStartChatOpensASessionWithBudgetAndReadOnlyRepository(t *testing.T) {
	fake, client := newPlatform(t, memoryRegistry{}, nil)
	session, err := client.StartChat(t.Context(), "Request 7: trial")
	if err != nil || session != "sesn_1" {
		t.Fatalf("session %q, error %v", session, err)
	}
	var sent struct {
		Agent  string
		Title  string
		Budget struct {
			MaxListCost struct{ Amount, Currency string } `json:"max_list_cost"`
		}
		Resources []struct {
			Type               string
			URL                string
			MountPath          string `json:"mount_path"`
			AuthorizationToken string `json:"authorization_token"`
			Checkout           struct{ Type, Name string }
		}
	}
	if err := json.Unmarshal([]byte(fake.bodies["POST /v1/sessions"][0]), &sent); err != nil {
		t.Fatal(err)
	}
	if sent.Agent != "agent_1" || sent.Budget.MaxListCost.Amount != "300" || sent.Budget.MaxListCost.Currency != "USD" {
		t.Errorf("unexpected session %+v", sent)
	}
	resource := sent.Resources[0]
	if resource.Type != "github_repository" || resource.MountPath != "/workspace/repository" || resource.AuthorizationToken != "read-token" || resource.Checkout.Name != "main" {
		t.Errorf("unexpected repository %+v", resource)
	}
}

func TestAgentsAreCreatedOnceAndUpdatedOnlyWhenTheirDefinitionChanges(t *testing.T) {
	registry := memoryRegistry{}
	fake, client := newPlatform(t, registry, map[string]string{"POST /v1/agents/agent_1": `{"id":"agent_1","type":"agent"}`})
	for range 2 {
		if _, err := client.StartBuild(t.Context(), "x"); err != nil {
			t.Fatal(err)
		}
	}
	if created := len(fake.bodies["POST /v1/agents"]); created != 3 {
		t.Errorf("created %d agents, want 3", created)
	}
	restarted := func() *Client {
		return &Client{api: client.api, config: client.config, registry: registry, tokens: client.tokens}
	}
	if _, err := restarted().StartChat(t.Context(), "x"); err != nil {
		t.Fatal(err)
	}
	if len(fake.bodies["POST /v1/agents"]) != 3 || len(fake.bodies["POST /v1/agents/agent_1"]) != 0 {
		t.Error("unchanged agents were sent again")
	}
	registry[chatName] = [2]string{"agent_1", "older"}
	if _, err := restarted().StartChat(t.Context(), "x"); err != nil {
		t.Fatal(err)
	}
	if len(fake.bodies["POST /v1/agents/agent_1"]) != 1 {
		t.Error("a changed agent was not updated")
	}
}

func TestTheChatAgentCannotWriteOrRunAnything(t *testing.T) {
	if off := disabledTools(t, chatSpec(Config{})); !slices.Equal(off, []string{"bash", "edit", "web_fetch", "web_search", "write"}) {
		t.Errorf("disabled tools %v", off)
	}
}

func TestTheReviewerCannotEditAndNobodyReachesTheWeb(t *testing.T) {
	if off := disabledTools(t, reviewerSpec(Config{})); !slices.Equal(off, []string{"edit", "web_fetch", "web_search", "write"}) {
		t.Errorf("reviewer: disabled tools %v", off)
	}
	if off := disabledTools(t, leadSpec(Config{}, "agent_9")); !slices.Equal(off, []string{"web_fetch", "web_search"}) {
		t.Errorf("lead: disabled tools %v", off)
	}
}

func disabledTools(t *testing.T, spec any) []string {
	raw, err := json.Marshal(spec)
	if err != nil {
		t.Fatal(err)
	}
	var decoded struct {
		Tools []struct {
			Configs []struct {
				Name    string
				Enabled *bool
			}
		}
	}
	if err := json.Unmarshal(raw, &decoded); err != nil {
		t.Fatal(err)
	}
	var off []string
	for _, tool := range decoded.Tools {
		for _, config := range tool.Configs {
			if config.Enabled != nil && !*config.Enabled {
				off = append(off, config.Name)
			}
		}
	}
	slices.Sort(off)
	return off
}

func TestReadReturnsMessagesCallsCostAndState(t *testing.T) {
	_, client := newPlatform(t, memoryRegistry{}, map[string]string{
		"GET /v1/sessions/sesn_1": `{"id":"sesn_1","type":"session","status":"idle","usage":{"list_cost":{"amount":"42","currency":"USD"}}}`,
		"GET /v1/sessions/sesn_1/events": `{"data":[
			{"id":"e1","type":"agent.message","processed_at":"2026-12-26T08:00:00Z","content":[{"type":"text","text":"Hello"}]},
			{"id":"e2","type":"agent.custom_tool_use","processed_at":"2026-12-26T08:00:01Z","name":"ask_question","input":{"question":"Which screen?"}},
			{"id":"e3","type":"agent.custom_tool_use","processed_at":"2026-12-26T08:00:02Z","name":"ask_question","input":{},"evaluated_permission":"deny"},
			{"id":"e6","type":"agent.tool_use","processed_at":"2026-12-26T08:00:02Z","name":"read","input":{"file_path":"/workspace/repository/a.kt"}},
			{"id":"e7","type":"agent.thread_message_sent","processed_at":"2026-12-26T08:00:02Z","to_session_thread_id":"sthr_1","content":[]},
			{"id":"e4","type":"agent.message","processed_at":null,"content":[{"type":"text","text":"not yet"}]}]}`,
		"GET /v1/sessions/sesn_1/events newest": `{"data":[{"id":"e5","type":"session.status_idle","processed_at":"2026-12-26T08:00:03Z","stop_reason":{"type":"requires_action","event_ids":["e2"]}}]}`,
	})
	feed, err := client.Read(t.Context(), "sesn_1", time.Date(2026, 12, 26, 7, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if feed.Cents != 42 || feed.State != request.SessionWaiting || len(feed.Entries) != 4 {
		t.Fatalf("unexpected feed %+v", feed)
	}
	if feed.Entries[0].Text != "Hello" || feed.Entries[1].Call.Name != "ask_question" || !strings.Contains(string(feed.Entries[1].Call.Input), "Which screen?") {
		t.Errorf("unexpected entries %+v", feed.Entries)
	}
	if feed.Entries[2].Step.Detail != "a.kt" || feed.Entries[3].Step.Kind != request.StepReview {
		t.Errorf("unexpected steps %+v", feed.Entries[2:])
	}
}

func TestStopReasonsBecomeSessionStates(t *testing.T) {
	for reason, want := range map[string]request.SessionState{
		"end_turn": request.SessionEnded, "budget_reached": request.SessionOutOfCash, "retries_exhausted": request.SessionBroken,
	} {
		_, client := newPlatform(t, memoryRegistry{}, map[string]string{
			"GET /v1/sessions/s/events newest": `{"data":[{"id":"e","type":"session.status_idle","processed_at":"2026-12-26T08:00:03Z","stop_reason":{"type":"` + reason + `"}}]}`,
		})
		if state, err := client.stateOf(t.Context(), "s", "idle"); err != nil || state != want {
			t.Errorf("%s: state %q, error %v", reason, state, err)
		}
	}
}

func TestSendAnswersACallOrStartsATurnWithAFreshToken(t *testing.T) {
	fake, client := newPlatform(t, memoryRegistry{}, map[string]string{
		"POST /v1/sessions/s/events":          `{"data":[]}`,
		"GET /v1/sessions/s/resources":        `{"data":[{"id":"res_1","type":"github_repository"},{"id":"res_2","type":"file"}]}`,
		"POST /v1/sessions/s/resources/res_1": `{"id":"res_1","type":"github_repository"}`,
	})
	if err := client.Send(t.Context(), "s", request.Outgoing{CallID: "call_1", Text: "Evet"}, nil); err != nil {
		t.Fatal(err)
	}
	if err := client.Send(t.Context(), "s", request.Outgoing{Text: "Hello"}, nil); err != nil {
		t.Fatal(err)
	}
	events := fake.bodies["POST /v1/sessions/s/events"]
	if !strings.Contains(events[0], `"custom_tool_use_id":"call_1"`) || !strings.Contains(events[1], `"user.message"`) {
		t.Errorf("unexpected events %v", events)
	}
	if renewed := fake.bodies["POST /v1/sessions/s/resources/res_1"]; len(renewed) != 1 || !strings.Contains(renewed[0], "read-token") {
		t.Errorf("token renewals %v", renewed)
	}
}

func TestOutputsKeepTheNewestDownloadableFileOfAName(t *testing.T) {
	_, client := newPlatform(t, memoryRegistry{}, map[string]string{
		"GET /v1/files": `{"data":[
			{"id":"new","filename":"change.patch","downloadable":true,"created_at":"2026-12-26T09:00:00Z"},
			{"id":"old","filename":"change.patch","downloadable":true,"created_at":"2026-12-26T08:00:00Z"},
			{"id":"closed","filename":"a.png","downloadable":false,"created_at":"2026-12-26T08:00:00Z"}]}`,
	})
	files, err := client.Outputs(t.Context(), "s")
	if err != nil || len(files) != 1 || files["change.patch"] != "new" {
		t.Errorf("files %v, error %v", files, err)
	}
}

func TestPicturesTravelWithTheMessage(t *testing.T) {
	const events = "POST /v1/sessions/sesn_1/events"
	fake, client := newPlatform(t, memoryRegistry{}, map[string]string{
		events: `{"data":[]}`, "GET /v1/sessions/sesn_1/resources": `{"data":[]}`,
	})
	picture := request.Attachment{Type: "image/png", Content: []byte("abc")}
	for _, outgoing := range []request.Outgoing{{Text: "Look"}, {CallID: "call", Text: "Look"}} {
		if err := client.Send(t.Context(), "sesn_1", outgoing, []request.Attachment{picture}); err != nil {
			t.Fatal(err)
		}
	}
	for _, body := range fake.bodies[events] {
		if !strings.Contains(body, `"data":"YWJj"`) || !strings.Contains(body, `"media_type":"image/png"`) || !strings.Contains(body, "Look") {
			t.Errorf("sent %s", body)
		}
	}
}

func TestAMissingFileIsToldApartFromAnOutage(t *testing.T) {
	status := http.StatusNotFound
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		io.WriteString(w, `{"type":"error","error":{"type":"not_found_error","message":"File not found."}}`)
	}))
	t.Cleanup(server.Close)
	client := NewClient(Config{APIKey: "key"}, memoryRegistry{}, fixedToken(""), option.WithBaseURL(server.URL), option.WithMaxRetries(0))
	if _, err := client.Download(t.Context(), "file_1"); !errors.Is(err, request.ErrFileGone) {
		t.Errorf("got %v", err)
	}
	status = http.StatusInternalServerError
	if _, err := client.Download(t.Context(), "file_1"); err == nil || errors.Is(err, request.ErrFileGone) {
		t.Errorf("got %v", err)
	}
}

func TestFilesTravelAsDocumentsWithTheirNames(t *testing.T) {
	const events = "POST /v1/sessions/sesn_1/events"
	fake, client := newPlatform(t, memoryRegistry{}, map[string]string{
		events: `{"data":[]}`, "GET /v1/sessions/sesn_1/resources": `{"data":[]}`,
	})
	files := []request.Attachment{
		{Name: "list.pdf", Type: request.PDF, Content: []byte("abc")},
		{Name: "not.md", Type: "text/markdown", Content: []byte("# Price")},
	}
	for _, outgoing := range []request.Outgoing{{Text: "Look"}, {CallID: "call", Text: "Look"}} {
		if err := client.Send(t.Context(), "sesn_1", outgoing, files); err != nil {
			t.Fatal(err)
		}
	}
	for _, body := range fake.bodies[events] {
		for _, part := range []string{`"type":"document"`, `"title":"list.pdf"`, `"media_type":"application/pdf"`, `"data":"YWJj"`, `"title":"not.md"`, `"media_type":"text/plain"`, `"data":"# Price"`} {
			if !strings.Contains(body, part) {
				t.Errorf("%s is missing in %s", part, body)
			}
		}
	}
}

func TestARefusedFileIsToldApartFromAnOutage(t *testing.T) {
	status := http.StatusBadRequest
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		io.WriteString(w, `{"type":"error","error":{"type":"invalid_request_error","message":"no"}}`)
	}))
	t.Cleanup(server.Close)
	client := NewClient(Config{APIKey: "key"}, memoryRegistry{}, fixedToken(""), option.WithBaseURL(server.URL), option.WithMaxRetries(0))
	outgoing := request.Outgoing{CallID: "call", Text: "Look"}
	files := []request.Attachment{{Name: "list.pdf", Type: request.PDF}}
	if err := client.Send(t.Context(), "sesn_1", outgoing, files); !errors.Is(err, request.ErrAttachmentRefused) {
		t.Errorf("got %v", err)
	}
	if err := client.Send(t.Context(), "sesn_1", outgoing, nil); err == nil || errors.Is(err, request.ErrAttachmentRefused) {
		t.Errorf("without a file: got %v", err)
	}
	status = http.StatusInternalServerError
	if err := client.Send(t.Context(), "sesn_1", outgoing, files); err == nil || errors.Is(err, request.ErrAttachmentRefused) {
		t.Errorf("in an outage: got %v", err)
	}
}

func TestThePromptsNameTheProductAndItsRules(t *testing.T) {
	config := Config{Branch: "trunk", Rules: request.Rules{
		Product: "Shop", About: "It sells.", OpenPaths: []string{"code/shop/shop-ui/src/*"}, ClosedPaths: []string{"*/pom.xml"},
		Projects: []request.Project{{Name: "shop-ui", Title: "UI", Path: "code/shop/shop-ui", Stack: "react"}},
		Scopes:   []request.Scope{{Name: "shop-ui"}},
	}}
	for name, prompt := range map[string]string{"chat": chatPrompt, "lead": leadPrompt, "reviewer": reviewerPrompt} {
		text := filled(prompt, config)
		if strings.Contains(text, "{{") || !strings.Contains(text, "Shop") {
			t.Errorf("%s: a value is missing in\n%s", name, text)
		}
	}
	lead := filled(leadPrompt, config)
	for _, part := range []string{"shop-ui in code/shop/shop-ui: UI. Review rules: factory/roles/reviewer-react.md", "origin/trunk", "code/shop/shop-ui/src/*", "*/pom.xml"} {
		if !strings.Contains(lead, part) {
			t.Errorf("%q is missing in the prompt of the lead", part)
		}
	}
}

func TestTheLeadMayNameOnlyTheScopesOfTheRepository(t *testing.T) {
	raw, err := json.Marshal(leadSpec(Config{Rules: request.Rules{Scopes: []request.Scope{{Name: "shop-api"}, {Name: "all"}}}}, "agent_9"))
	if err != nil || !strings.Contains(string(raw), `"enum":["shop-api","all"]`) {
		t.Errorf("got %s, error %v", raw, err)
	}
}
