package request

import (
	"errors"
	"strings"
	"testing"
	"time"
)

var noon = time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC)

func opened(t *testing.T) *Request {
	t.Helper()
	r, _, err := Open(7, Said{Text: "I want a customer filter in the order list"}, nil, noon)
	if err != nil {
		t.Fatal(err)
	}
	r.ID = 41
	return r
}

func validBrief() Brief {
	return Brief{Title: "Customer filter", Goal: "Find an order fast", Changes: []string{"A filter is added"}, Acceptance: []string{"Choosing a customer narrows the list"}}
}

func validOutcome() Outcome {
	return Outcome{Type: "feat", Scope: "shop-ui-admin", Subject: "add customer filter to the order list", Summary: []string{"The filter was added"}, HowToCheck: []string{"Open the Orders screen"}, Tests: []string{"OrderViewModel"}}
}

func summarised(t *testing.T) *Request {
	t.Helper()
	r := opened(t)
	if _, err := r.ProposeBrief("call-1", validBrief(), noon); err != nil {
		t.Fatal(err)
	}
	return r
}

func building(t *testing.T) *Request {
	t.Helper()
	r := summarised(t)
	if _, err := r.Approve(Load{}, DefaultLimits(), noon); err != nil {
		t.Fatal(err)
	}
	return r
}

func finished(t *testing.T) *Request {
	t.Helper()
	r := building(t)
	if _, err := r.Deliver("call-2", validOutcome(), noon); err != nil {
		t.Fatal(err)
	}
	return r
}

func accepted(t *testing.T) *Request {
	t.Helper()
	r := finished(t)
	if _, err := r.Accept(noon); err != nil {
		t.Fatal(err)
	}
	return r
}

func TestARequestWalksFromTheFirstSentenceToProduction(t *testing.T) {
	r := accepted(t)
	r.Published(331, "https://example.test/331")
	r.Released(noon)
	if r.Status != Live || r.PRNumber != 331 || r.FinishedAt == nil {
		t.Fatalf("unexpected end state %+v", r)
	}
}

func TestOpenRefusesAnEmptySentence(t *testing.T) {
	if _, _, err := Open(7, Said{Text: "  \n"}, nil, noon); !errors.Is(err, ErrEmptyText) {
		t.Fatalf("got %v", err)
	}
}

func TestOpenQueuesTheFirstSentenceForTheAgent(t *testing.T) {
	r := opened(t)
	if r.Status != Asking || len(r.Outbox) != 1 || r.Outbox[0].CallID != "" {
		t.Fatalf("unexpected request %+v", r)
	}
}

func TestAnAnswerGoesToTheQuestionThatWaits(t *testing.T) {
	r := opened(t)
	r.Outbox = nil
	question := Question{Text: "Which screen?", Options: []Option{{Label: "Orders"}, {Label: "Customers"}}}
	if _, err := r.Ask("call-9", question, noon); err != nil {
		t.Fatal(err)
	}
	if _, err := r.Say(Said{Text: "Orders"}, noon); err != nil {
		t.Fatal(err)
	}
	if r.PendingCall != "" || len(r.Outbox) != 1 || r.Outbox[0].CallID != "call-9" || r.Questions != 1 {
		t.Fatalf("unexpected request %+v", r)
	}
}

func TestOnlyOneQuestionWaitsAtATime(t *testing.T) {
	r := opened(t)
	question := Question{Text: "Which screen?", Options: []Option{{Label: "Orders"}, {Label: "Customers"}}}
	if _, err := r.Ask("call-1", question, noon); err != nil {
		t.Fatal(err)
	}
	if _, err := r.Ask("call-2", question, noon); !errors.Is(err, ErrQuestionWaits) {
		t.Fatalf("got %v", err)
	}
	if r.PendingCall != "call-1" {
		t.Fatalf("pending call is %q", r.PendingCall)
	}
}

func TestAQuestionNeedsTwoOptionsAndARecommendationAmongThem(t *testing.T) {
	cases := map[string]Question{
		"no text":                {Options: []Option{{Label: "A"}, {Label: "B"}}},
		"one option":             {Text: "?", Options: []Option{{Label: "A"}}},
		"empty label":            {Text: "?", Options: []Option{{Label: "A"}, {Label: " "}}},
		"recommendation outside": {Text: "?", Options: []Option{{Label: "A"}, {Label: "B"}}, Recommended: 2},
	}
	for name, question := range cases {
		t.Run(name, func(t *testing.T) {
			if _, err := opened(t).Ask("call", question, noon); err == nil {
				t.Fatal("accepted")
			}
		})
	}
}

func TestACorrectionOfTheSummaryReturnsToTheQuestions(t *testing.T) {
	r := summarised(t)
	r.Outbox = nil
	if _, err := r.Say(Said{Text: "Add a date filter too"}, noon); err != nil {
		t.Fatal(err)
	}
	if r.Status != Asking || len(r.Outbox) != 1 {
		t.Fatalf("unexpected request %+v", r)
	}
}

func TestASummaryNeedsATitleAChangeAndAnAcceptanceRule(t *testing.T) {
	for name, strip := range map[string]func(*Brief){
		"title":      func(b *Brief) { b.Title = "" },
		"goal":       func(b *Brief) { b.Goal = "" },
		"changes":    func(b *Brief) { b.Changes = nil },
		"acceptance": func(b *Brief) { b.Acceptance = nil },
	} {
		t.Run(name, func(t *testing.T) {
			brief := validBrief()
			strip(&brief)
			if _, err := opened(t).ProposeBrief("call", brief, noon); err == nil {
				t.Fatal("accepted")
			}
		})
	}
}

func TestApprovalStartsAFreshSessionAndClosesTheChatBill(t *testing.T) {
	r := summarised(t)
	r.Session = "sesn_chat"
	r.Charge(120)
	if _, err := r.Approve(Load{}, DefaultLimits(), noon); err != nil {
		t.Fatal(err)
	}
	if r.Status != Building || r.Session != "" || r.ChatCents != 120 || r.CostCents != 120 || r.ApprovedAt == nil {
		t.Fatalf("unexpected request %+v", r)
	}
	if spent := r.Charge(30); spent != 30 || r.CostCents != 150 {
		t.Fatalf("spent %d, cost %d", spent, r.CostCents)
	}
}

func TestApprovalWaitsWhileThreeRequestsAreInReview(t *testing.T) {
	if _, err := summarised(t).Approve(Load{InReview: 3}, DefaultLimits(), noon); !errors.Is(err, ErrReviewFull) {
		t.Fatalf("got %v", err)
	}
}

func TestApprovalStopsAtTheMonthlyLimit(t *testing.T) {
	if _, err := summarised(t).Approve(Load{MonthCents: 18000}, DefaultLimits(), noon); !errors.Is(err, ErrMonthSpent) {
		t.Fatalf("got %v", err)
	}
}

func TestASecondApprovalIsRefused(t *testing.T) {
	if _, err := building(t).Approve(Load{}, DefaultLimits(), noon); !errors.Is(err, ErrNotNow) {
		t.Fatalf("got %v", err)
	}
}

func TestASecondAcceptanceIsRefused(t *testing.T) {
	if _, err := accepted(t).Accept(noon); !errors.Is(err, ErrNotNow) {
		t.Fatalf("got %v", err)
	}
}

func TestAChangeRequestKeepsTheCodingSession(t *testing.T) {
	r := finished(t)
	r.Session = "sesn_build"
	r.Outbox = nil
	if _, err := r.Say(Said{Text: "Put the filter on top"}, noon); err != nil {
		t.Fatal(err)
	}
	if r.Status != Building || r.Session != "sesn_build" || r.Rounds != 1 || len(r.Outbox) != 1 {
		t.Fatalf("unexpected request %+v", r)
	}
}

func TestAnOutcomeMustFitTheCommitRules(t *testing.T) {
	for name, spoil := range map[string]func(*Outcome){
		"unknown type":   func(o *Outcome) { o.Type = "feature" },
		"upper case":     func(o *Outcome) { o.Subject = "Add filter" },
		"full stop":      func(o *Outcome) { o.Subject = "add filter." },
		"two lines":      func(o *Outcome) { o.Subject = "add filter\n[skip ci]" },
		"skip flag":      func(o *Outcome) { o.Subject = "add filter [skip-tests]" },
		"no summary":     func(o *Outcome) { o.Summary = nil },
		"nothing to see": func(o *Outcome) { o.HowToCheck = nil },
		"no test":        func(o *Outcome) { o.Tests = nil },
	} {
		t.Run(name, func(t *testing.T) {
			outcome := validOutcome()
			spoil(&outcome)
			if _, err := building(t).Deliver("call", outcome, noon); err == nil {
				t.Fatal("accepted")
			}
		})
	}
}

func TestAPatchThatNoLongerFitsGoesBackToTheAgent(t *testing.T) {
	r := accepted(t)
	r.Outbox = nil
	r.Rework("order.tsx does not fit", noon)
	if r.Status != Building || len(r.Outbox) != 1 || !strings.Contains(r.Outbox[0].Text, "order.tsx does not fit") {
		t.Fatalf("unexpected request %+v", r)
	}
}

func TestAnAgentThatFinishesWithoutAResultIsRemindedTwiceThenStopped(t *testing.T) {
	r := building(t)
	r.Remind(noon)
	r.Remind(noon)
	if r.Status != Building {
		t.Fatalf("stopped too early")
	}
	r.Remind(noon)
	if r.Status != Stopped || r.StopReason == "" {
		t.Fatalf("unexpected request %+v", r)
	}
}

func TestAStoppedBuildCanBeTriedAgainWithANewSession(t *testing.T) {
	r := building(t)
	r.Session = "sesn_old"
	r.Stop("The limit is reached", noon)
	if _, err := r.Retry(Load{}, DefaultLimits(), noon); err != nil {
		t.Fatal(err)
	}
	if r.Status != Building || r.Session != "" || r.StopReason != "" {
		t.Fatalf("unexpected request %+v", r)
	}
}

func TestAStoppedChatCannotBeTriedAgain(t *testing.T) {
	r := opened(t)
	r.Stop("The limit is reached", noon)
	if _, err := r.Retry(Load{}, DefaultLimits(), noon); !errors.Is(err, ErrNotNow) {
		t.Fatalf("got %v", err)
	}
}

func TestCancelIsPossibleUntilThePullRequestOpens(t *testing.T) {
	for name, r := range map[string]*Request{"asking": opened(t), "summary": summarised(t), "building": building(t), "result": finished(t)} {
		if _, err := r.Cancel(noon); err != nil || r.Status != Closed {
			t.Errorf("%s: %v %s", name, err, r.Status)
		}
	}
	if _, err := accepted(t).Cancel(noon); !errors.Is(err, ErrNotNow) {
		t.Fatalf("got %v", err)
	}
}

func TestEventsAreHandledOnceAcrossOverlappingReads(t *testing.T) {
	r := opened(t)
	if !r.FirstSight("evt-1", noon) || r.FirstSight("evt-1", noon) {
		t.Fatal("event was not handled exactly once")
	}
	r.FirstSight("evt-2", noon.Add(5*time.Minute))
	if _, kept := r.Seen["evt-1"]; kept {
		t.Fatal("old event is still remembered")
	}
	if !r.ReadFrom().Before(noon.Add(5 * time.Minute)) {
		t.Fatal("reads do not overlap")
	}
	if r.FirstSight("evt-0", noon) {
		t.Fatal("an event from before the remembered window was handled")
	}
}

func TestTheBranchCarriesTheRequestPrefix(t *testing.T) {
	if got := NewProposal(accepted(t), nil, testRules(), "").Branch; got != "agent/request-41" {
		t.Fatalf("got %s", got)
	}
}

func TestARequestKnowsHowLongItStayedInEachStep(t *testing.T) {
	r := opened(t)
	at := func(minutes int) time.Time { return noon.Add(time.Duration(minutes) * time.Minute) }
	steps := []func() ([]Message, error){
		func() ([]Message, error) { return r.ProposeBrief("1", validBrief(), at(10)) },
		func() ([]Message, error) { return r.Approve(Load{}, DefaultLimits(), at(15)) },
		func() ([]Message, error) { return r.Deliver("2", validOutcome(), at(45)) },
		func() ([]Message, error) { return r.Say(Said{Text: "Put it on the right"}, at(50)) },
	}
	for _, step := range steps {
		if _, err := step(); err != nil {
			t.Fatal(err)
		}
	}
	r.Stop("x", at(55))
	want := map[Status]int64{Asking: 600, Summary: 300, Building: 2100, Result: 300}
	for status, seconds := range want {
		if r.SpentIn[status] != seconds {
			t.Errorf("%s took %d, want %d", status, r.SpentIn[status], seconds)
		}
	}
	if r.EndedIn != Building {
		t.Errorf("stopped in %q", r.EndedIn)
	}
	if _, err := r.Cancel(at(60)); err != nil || r.EndedIn != Building {
		t.Errorf("closing forgot where it stopped: %q %v", r.EndedIn, err)
	}
}

func TestANewRequestCarriesWhatTheFinishedOneSettled(t *testing.T) {
	previous := accepted(t)
	if _, _, err := Open(7, Said{Text: "The date too"}, previous, noon); !errors.Is(err, ErrNotEnded) {
		t.Fatalf("a running request was continued: %v", err)
	}
	previous.Released(noon)
	r, messages, err := Open(7, Said{Text: "The date too"}, previous, noon)
	if err != nil {
		t.Fatal(err)
	}
	if r.FollowsID != 41 || messages[0].Text != "The date too" || r.Title != "The date too" {
		t.Errorf("request %+v, message %q", r, messages[0].Text)
	}
	for _, part := range []string{"The date too", "Customer filter", "The filter was added"} {
		if !strings.Contains(r.Outbox[0].Text, part) {
			t.Errorf("%q is missing in %q", part, r.Outbox[0].Text)
		}
	}
}

func TestADeliveredRequestIsJudgedOnce(t *testing.T) {
	r := accepted(t)
	if _, err := r.Judge(Worked, noon); !errors.Is(err, ErrNotNow) {
		t.Fatalf("judged before it is live: %v", err)
	}
	r.Released(noon)
	if _, err := r.Judge("great", noon); err == nil || r.Verdict != "" {
		t.Fatal("an unknown verdict was taken")
	}
	if _, err := r.Judge(Failed, noon); err != nil || r.Verdict != Failed {
		t.Fatalf("verdict %q %v", r.Verdict, err)
	}
	if _, err := r.Judge(Worked, noon); !errors.Is(err, ErrNotNow) {
		t.Fatalf("judged twice: %v", err)
	}
}

func TestAMessageTakesAtMostFourPictures(t *testing.T) {
	if _, err := opened(t).Say(Said{Text: "Look", Pictures: make([]string, 5)}, noon); !errors.Is(err, ErrTooManyAttachments) {
		t.Errorf("got %v", err)
	}
}
