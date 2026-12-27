package request

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"
)

type stage struct {
	t          *testing.T
	clock      time.Time
	store      *memoryStore
	agents     *fakeAgents
	repository *fakeRepository
	service    *Service
	engine     *Engine
	owner      Viewer
}

func newStage(t *testing.T) *stage {
	t.Helper()
	s := &stage{
		t: t, clock: noon, store: newMemoryStore(), repository: &fakeRepository{state: PullOpen}, owner: Viewer{ID: 7},
		agents: &fakeAgents{feed: Feed{State: SessionRunning}, files: map[string]string{patchFile: "file_patch", "a.png": "file_a"}},
	}
	now := func() time.Time { return s.clock }
	s.service = NewService(s.store, s.agents, DefaultLimits(), now)
	s.engine = NewEngine(s.store, s.agents, s.repository, testRules(), "https://requests.example.test", now, 0)
	return s
}

func (s *stage) open() int64 {
	s.t.Helper()
	r, err := s.service.Open(context.Background(), s.owner, Opening{Said: Said{Text: "I want a filter"}})
	if err != nil {
		s.t.Fatal(err)
	}
	return r.ID
}

func (s *stage) tick() {
	s.clock = s.clock.Add(time.Second)
	s.engine.Tick(context.Background())
}

func (s *stage) agentCalls(eventID, name string, input any) {
	s.t.Helper()
	raw, err := json.Marshal(input)
	if err != nil {
		s.t.Fatal(err)
	}
	s.clock = s.clock.Add(time.Second)
	s.agents.feed.Entries = append(s.agents.feed.Entries, Entry{ID: eventID, At: s.clock, Call: &Call{Name: name, Input: raw}})
	s.tick()
}

func (s *stage) request(id int64) *Request {
	s.t.Helper()
	r, err := s.store.Find(context.Background(), id)
	if err != nil {
		s.t.Fatal(err)
	}
	return r
}

func (s *stage) must(err error) {
	s.t.Helper()
	if err != nil {
		s.t.Fatal(err)
	}
}

func (s *stage) toBuilding() int64 {
	id := s.open()
	s.tick()
	s.agentCalls("evt-summary", "propose_summary", validBrief())
	s.must(s.service.Approve(context.Background(), s.owner, id))
	s.agents.feed.Entries = nil
	s.tick()
	return id
}

func withShot() Outcome {
	outcome := validOutcome()
	outcome.Screenshots = []Screenshot{{File: "a.png", Caption: "The filter is open"}}
	return outcome
}

func (s *stage) toResult() int64 {
	id := s.toBuilding()
	s.agentCalls("evt-result", "submit_result", withShot())
	return id
}

func TestEngineCarriesARequestToProduction(t *testing.T) {
	s := newStage(t)
	id := s.toResult()
	if r := s.request(id); r.Status != Result || r.Outcome.PatchFileID != "file_patch" || r.Outcome.Screenshots[0].FileID != "file_a" {
		t.Fatalf("unexpected request %+v", r)
	}
	s.must(s.service.Accept(context.Background(), s.owner, id))
	s.tick()
	if r := s.request(id); r.PRNumber != 331 {
		t.Fatalf("no pull request: %+v", r)
	}
	s.repository.state = PullLive
	s.tick()
	if r := s.request(id); r.Status != Live {
		t.Fatalf("status is %s", r.Status)
	}
	if len(s.repository.proposals) != 1 || strings.Join(s.agents.started, ",") != "chat,build" {
		t.Fatalf("proposals %d, sessions %v", len(s.repository.proposals), s.agents.started)
	}
}

func TestEngineHandlesAnEventOnceAlthoughEveryReadReturnsIt(t *testing.T) {
	s := newStage(t)
	id := s.open()
	question := Question{Text: "Which screen?", Options: []Option{{Label: "A"}, {Label: "B"}}}
	s.agentCalls("evt-1", "ask_question", question)
	s.tick()
	s.must(s.service.Say(context.Background(), s.owner, id, Said{Text: "A"}))
	s.tick()
	s.tick()
	if r := s.request(id); r.Questions != 1 || r.PendingCall != "" {
		t.Fatalf("unexpected request %+v", r)
	}
	last := s.agents.sent[len(s.agents.sent)-1]
	if last.CallID != "evt-1" || last.Text != "A" || len(s.agents.sent) != 2 {
		t.Fatalf("sent %+v", s.agents.sent)
	}
}

func TestEngineTellsTheAgentWhatIsWrongWithACall(t *testing.T) {
	s := newStage(t)
	s.open()
	s.tick()
	s.agentCalls("evt-1", "ask_question", Question{Text: "?"})
	s.tick()
	last := s.agents.sent[len(s.agents.sent)-1]
	if !last.IsError || last.CallID != "evt-1" {
		t.Fatalf("sent %+v", last)
	}
}

func TestEngineReturnsABadPatchToTheAgent(t *testing.T) {
	s := newStage(t)
	id := s.toBuilding()
	s.repository.problem = &PatchError{Problem: "outside the product folders: k8s/x.yml"}
	s.agentCalls("evt-result", "submit_result", withShot())
	s.tick()
	last := s.agents.sent[len(s.agents.sent)-1]
	if s.request(id).Status != Building || !last.IsError || !strings.Contains(last.Text, "k8s/x.yml") {
		t.Fatalf("status %s, sent %+v", s.request(id).Status, last)
	}
}

func TestEngineRefusesAResultWithoutItsFilesOrScreenshots(t *testing.T) {
	missing := withShot()
	missing.Screenshots[0].File = "b.png"
	noBefore := withShot()
	noBefore.Screenshots[0].Before = "a-before.png"
	for name, outcome := range map[string]Outcome{"missing file": missing, "missing before": noBefore, "no screenshot": validOutcome()} {
		t.Run(name, func(t *testing.T) {
			s := newStage(t)
			id := s.toBuilding()
			s.agentCalls("evt-result", "submit_result", outcome)
			s.tick()
			if s.request(id).Status != Building || !s.agents.sent[len(s.agents.sent)-1].IsError {
				t.Fatal("accepted")
			}
		})
	}
}

func TestEngineReworksAResultThatNoLongerFitsMain(t *testing.T) {
	s := newStage(t)
	id := s.toResult()
	s.must(s.service.Accept(context.Background(), s.owner, id))
	s.repository.problem = &PatchError{Problem: "conflict"}
	s.tick()
	if r := s.request(id); r.Status != Building || r.PRNumber != 0 {
		t.Fatalf("unexpected request %+v", r)
	}
}

func TestEngineRemindsAnAgentThatStoppedOnlyAfterThingsSettle(t *testing.T) {
	s := newStage(t)
	id := s.toBuilding()
	s.agents.feed.State = SessionEnded
	s.tick()
	if s.request(id).Reminders != 0 {
		t.Fatal("reminded right after a message was sent")
	}
	s.clock = s.clock.Add(settleTime)
	s.tick()
	if s.request(id).Reminders != 1 {
		t.Fatal("not reminded")
	}
}

func TestEngineStopsAtTheBudget(t *testing.T) {
	s := newStage(t)
	id := s.toBuilding()
	s.agents.feed = Feed{State: SessionOutOfCash, Cents: 2003}
	s.tick()
	if r := s.request(id); r.Status != Stopped || r.CostCents != 2003 || s.store.spent != 2003 {
		t.Fatalf("unexpected request %+v", r)
	}
}

func TestEngineGivesUpWhenTheAgentsStayUnreachable(t *testing.T) {
	s := newStage(t)
	id := s.open()
	s.agents.down = errors.New("503")
	for range failuresToStop - 1 {
		s.tick()
	}
	if s.request(id).Status != Asking {
		t.Fatal("gave up too early")
	}
	s.tick()
	if s.request(id).Status != Stopped {
		t.Fatal("did not give up")
	}
}

func TestEngineShowsAgentTextOnlyInTheConversation(t *testing.T) {
	s := newStage(t)
	id := s.open()
	s.tick()
	s.agents.feed.Entries = []Entry{{ID: "evt-1", At: s.clock, Text: "Hello"}}
	s.tick()
	chat := len(s.store.messages[id])
	s.agentCalls("evt-2", "propose_summary", validBrief())
	s.must(s.service.Approve(context.Background(), s.owner, id))
	before := len(s.store.messages[id])
	s.agents.feed.Entries = []Entry{{ID: "evt-3", At: s.clock.Add(time.Second), Text: "Running mvn test"}}
	s.tick()
	s.tick()
	if chat != 2 || len(s.store.messages[id]) != before {
		t.Fatalf("chat %d, before %d, after %d", chat, before, len(s.store.messages[id]))
	}
}

func TestTheStepsOfABuildAreKeptOnceAndDetailsAreForTheAdmin(t *testing.T) {
	s := newStage(t)
	id := s.open()
	s.tick()
	s.clock = s.clock.Add(time.Second)
	s.agents.feed.Entries = []Entry{{ID: "chat-read", At: s.clock, Step: &Step{Kind: StepRead, Detail: "a.kt"}}}
	s.tick()
	if len(s.store.steps[id]) != 0 {
		t.Fatalf("the chat left steps %v", s.store.steps[id])
	}
	s.agents.feed.Entries = nil
	s.agentCalls("evt-summary", "propose_summary", validBrief())
	s.must(s.service.Approve(context.Background(), s.owner, id))
	s.agents.feed.Entries = nil
	s.tick()
	s.clock = s.clock.Add(time.Second)
	s.agents.feed.Entries = []Entry{
		{ID: "read", At: s.clock, Step: &Step{Kind: StepRead, Detail: "a.kt"}},
		{ID: "said", At: s.clock, Text: "Looking at the list"},
	}
	s.tick()
	s.tick()
	admin, _ := s.service.Steps(context.Background(), Viewer{ID: 1, Admin: true}, id)
	if len(admin) != 2 || admin[0].Detail != "a.kt" || admin[1].Kind != StepNote {
		t.Fatalf("the admin sees %+v", admin)
	}
	owner, _ := s.service.Steps(context.Background(), s.owner, id)
	if len(owner) != 1 || owner[0].Kind != StepRead || owner[0].Detail != "" {
		t.Fatalf("the owner sees %+v", owner)
	}
	if _, err := s.service.Steps(context.Background(), Viewer{ID: 8}, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("a stranger reads the steps: %v", err)
	}
}

func TestEngineKeepsWhyAPullRequestIsNotOpenedUntilItIs(t *testing.T) {
	s := newStage(t)
	id := s.toResult()
	s.must(s.service.Accept(context.Background(), s.owner, id))
	s.repository.problem = errors.New("GitHub answered 422")
	for range failuresToStop + 1 {
		s.tick()
	}
	if r := s.request(id); r.Status != Review || r.StopReason != "GitHub answered 422" {
		t.Fatalf("the reason is lost: %s %q", r.Status, r.StopReason)
	}
	s.repository.problem = nil
	s.tick()
	if r := s.request(id); r.PRNumber != 331 || r.StopReason != "" {
		t.Errorf("the reason outlived the problem: %d %q", r.PRNumber, r.StopReason)
	}
}

func TestThePicturesOfTheRequesterReachBothAgents(t *testing.T) {
	s := newStage(t)
	picture, err := s.service.AddAttachment(context.Background(), "screen.png", []byte("\x89PNG\r\n\x1a\n"))
	s.must(err)
	r, err := s.service.Open(context.Background(), s.owner, Opening{Said: Said{Text: "This screen", Pictures: []string{picture}}})
	s.must(err)
	s.tick()
	if len(s.agents.pictures) != 1 || s.agents.pictures[0].Type != "image/png" {
		t.Fatalf("the chat got %v", s.agents.pictures)
	}
	s.agentCalls("evt-summary", "propose_summary", validBrief())
	s.must(s.service.Approve(context.Background(), s.owner, r.ID))
	s.agents.feed.Entries = nil
	s.tick()
	if len(s.agents.pictures) != 2 {
		t.Fatalf("the build got %d pictures", len(s.agents.pictures)-1)
	}
}

func TestTheOldScreenIsShownNextToTheNewOne(t *testing.T) {
	s := newStage(t)
	s.agents.files["a-before.png"] = "file_before"
	id := s.toBuilding()
	outcome := withShot()
	outcome.Screenshots[0].Before = "a-before.png"
	s.agentCalls("evt-result", "submit_result", outcome)
	if shot := s.request(id).Outcome.Screenshots[0]; shot.BeforeFileID != "file_before" {
		t.Fatalf("screenshot %+v", shot)
	}
	if _, err := s.service.Screenshot(context.Background(), s.owner, id, "file_before"); err != nil {
		t.Error(err)
	}
}

func TestEnginePublishesThePatchItKeptAlthoughTheAgentsLostIt(t *testing.T) {
	s := newStage(t)
	id := s.toResult()
	s.agents.gone = true
	s.must(s.service.Accept(context.Background(), s.owner, id))
	s.tick()
	if len(s.repository.proposals) != 1 || string(s.repository.proposals[0].Patch) != "content of file_patch" {
		t.Fatalf("unexpected proposals %+v", s.repository.proposals)
	}
}

func TestEngineAsksForTheWorkAgainWhenThePatchIsLostEverywhere(t *testing.T) {
	s := newStage(t)
	id := s.toResult()
	s.tick()
	s.agents.gone = true
	s.store.files = map[int64]map[string][]byte{}
	s.must(s.service.Accept(context.Background(), s.owner, id))
	s.tick()
	if r := s.request(id); r.Status != Building || r.AcceptedAt != nil || len(r.Outbox) != 1 || !strings.Contains(r.Outbox[0].Text, "submit_result again") {
		t.Fatalf("unexpected request %+v", r)
	}
	s.agents.gone = false
	s.agentCalls("evt-again", "submit_result", withShot())
	s.must(s.service.Accept(context.Background(), s.owner, id))
	s.tick()
	if r := s.request(id); r.PRNumber != 331 {
		t.Errorf("no pull request: %+v", r)
	}
}

func TestTheWorkGoesOnWhenThePlatformRefusesAFile(t *testing.T) {
	s := newStage(t)
	s.agents.refusesFiles = true
	file, err := s.service.AddAttachment(context.Background(), "list.pdf", []byte("%PDF-1.7"))
	s.must(err)
	_, err = s.service.Open(context.Background(), s.owner, Opening{Said: Said{Text: "This file", Documents: []Document{{ID: file, Name: "list.pdf"}}}})
	s.must(err)
	s.tick()
	if len(s.agents.sent) != 1 || !strings.Contains(s.agents.sent[0].Text, "could not be opened: list.pdf") {
		t.Fatalf("sent %+v", s.agents.sent)
	}
}
