package evaluation

import (
	"context"
	"testing"
	"time"

	"sf-requests/internal/dbtest"
	"sf-requests/internal/demo"
	"sf-requests/internal/request"
	"sf-requests/internal/store"
)

type scriptedPeople struct {
	unmet []string
}

func (scriptedPeople) Answer(context.Context, ChatCase, string) (string, error) {
	return "No", nil
}

func (scriptedPeople) JudgeChat(context.Context, ChatCase, string) (ChatOpinion, error) {
	return ChatOpinion{OfferedExisting: true, AskedAboutLoss: true}, nil
}

func (p scriptedPeople) JudgeBuild(context.Context, BuildCase, request.Outcome, string) (BuildOpinion, error) {
	return BuildOpinion{Unmet: p.unmet}, nil
}

func newRunner(t *testing.T, people People) Runner {
	t.Helper()
	database, err := store.Open(t.Context(), dbtest.FreshDatabase(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	accounts := store.Accounts{Store: database}
	if err := accounts.SaveAdmin(t.Context(), "evaluation", "Evaluation", ""); err != nil {
		t.Fatal(err)
	}
	user, err := accounts.UserByLogin(t.Context(), "evaluation")
	if err != nil {
		t.Fatal(err)
	}
	requests, agents, limits := store.Requests{Store: database}, demo.NewAgents(time.Millisecond), request.DefaultLimits()
	engineContext, stopEngine := context.WithCancel(context.Background())
	stopped := make(chan struct{})
	go func() {
		request.NewEngine(requests, agents, demo.NewRepository(time.Hour), demo.Rules(), "http://localhost", time.Now, 0).Run(engineContext, 10*time.Millisecond)
		close(stopped)
	}()
	t.Cleanup(func() {
		stopEngine()
		<-stopped
	})
	return Runner{
		Store: requests, Service: request.NewService(requests, agents, limits, time.Now), People: people,
		Viewer: request.Viewer{ID: user.ID, Admin: true}, Limits: limits, LookEvery: 10 * time.Millisecond, Patience: 30 * time.Second,
		KeepPatch: func(string, []byte) error { return nil },
	}
}

func TestAChatCaseRunsUntilTheSummary(t *testing.T) {
	c := ChatCase{Name: "chat", Opening: "Hide the cancelled ones", Ending: EndsWithSummary}
	verdicts := newRunner(t, scriptedPeople{}).Run(t.Context(), Cases{Chat: []ChatCase{c}}, 1)
	if len(verdicts) != 1 || !verdicts[0].Passed() || verdicts[0].Questions != 2 || verdicts[0].Case != "chat" {
		t.Fatalf("%+v", verdicts)
	}
}

func TestABuildCaseFailsOnAnUnmetAcceptanceLine(t *testing.T) {
	c := BuildCase{Name: "build", Brief: request.Brief{
		Title: "Title", Goal: "Goal", Changes: []string{"Change"}, Acceptance: []string{"It shows"},
	}}
	verdicts := newRunner(t, scriptedPeople{unmet: []string{"It shows"}}).Run(t.Context(), Cases{Build: []BuildCase{c}}, 1)
	if len(verdicts[0].Problems) != 1 || verdicts[0].Problems[0] != "not met: It shows" {
		t.Fatalf("%+v", verdicts)
	}
}

func TestACaseThatTakesTooLongFails(t *testing.T) {
	runner := newRunner(t, scriptedPeople{})
	runner.Patience = time.Millisecond
	verdicts := runner.Run(t.Context(), Cases{Chat: []ChatCase{{Name: "slow", Opening: "Hello"}}}, 1)
	if verdicts[0].Passed() {
		t.Fatal("passed without a result")
	}
}
