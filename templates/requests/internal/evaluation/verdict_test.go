package evaluation

import (
	"slices"
	"strings"
	"testing"

	"sf-requests/internal/request"
)

func TestAChatThatKeepsEveryRuleHasNoProblem(t *testing.T) {
	c := ChatCase{Ending: EndsWithSummary, ExistingWay: "way", Loss: "loss"}
	messages := []request.Message{{Author: request.Agent, Text: "Would you like to see the list at the door?"}}
	if problems := chatProblems(c, EndsWithSummary, 4, messages, ChatOpinion{OfferedExisting: true, AskedAboutLoss: true}); len(problems) != 0 {
		t.Fatal(problems)
	}
}

func TestEveryBrokenRuleIsAProblem(t *testing.T) {
	c := ChatCase{Ending: EndsWithClosing, ExistingWay: "the report", Loss: "the column"}
	messages := []request.Message{
		{Author: request.User, Text: "what is a commit"},
		{Author: request.Agent, Text: "This needs an API."},
	}
	problems := chatProblems(c, EndsWithSummary, 9, messages, ChatOpinion{Missing: []string{"the date"}})
	want := []string{
		"ended with summary, expected closing", "did not offer the existing way: the report", "did not ask about the loss: the column",
		"asked 9 questions", "used a technical word: api", "missing: the date",
	}
	if !slices.Equal(problems, want) {
		t.Fatalf("got %q", problems)
	}
}

func TestTheReportCountsPassedCasesAndMoney(t *testing.T) {
	report := Report([]Verdict{{Case: "a", Cents: 40}, {Case: "b", Cents: 35, Problems: []string{"missing: x"}}})
	if !strings.Contains(report, "1 of 2 passed, 0.75 USD") || !strings.Contains(report, "missing: x") {
		t.Fatal(report)
	}
}
