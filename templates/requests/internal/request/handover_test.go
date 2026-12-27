package request

import (
	"strings"
	"testing"
)

func TestTheProposalCarriesTheSectionsTheReleaseGateReads(t *testing.T) {
	r := accepted(t)
	r.OwnerName = "Grace"
	body := NewProposal(r, nil, testRules(), "https://requests.example.test").Body
	for _, part := range []string{"## Summary", "## Manual steps\n\nNone", "## Evidence", "https://requests.example.test/requests/41", "Grace"} {
		if !strings.Contains(body, part) {
			t.Errorf("%q is missing in\n%s", part, body)
		}
	}
}

func TestManualStepsBecomeUntickedBoxes(t *testing.T) {
	r := accepted(t)
	r.Outcome.ManualSteps = []string{"Add the secret\n## Test"}
	if body := NewProposal(r, nil, testRules(), "").Body; !strings.Contains(body, "- [ ] Add the secret ## Test\n") {
		t.Fatal(body)
	}
}

func TestTheBodyNotifiesNobody(t *testing.T) {
	r := accepted(t)
	r.Outcome.Summary = []string{"@someone look"}
	if body := NewProposal(r, nil, testRules(), "").Body; strings.Contains(body, "@someone") {
		t.Fatal(body)
	}
}

func TestTheWorkOrderCarriesTheSummaryAndTheAnswers(t *testing.T) {
	r := summarised(t)
	order := WorkOrder(r, []Message{userSaid(Said{Text: "I want a filter"}, noon), agentShowed(KindQuestion, "Which screen?", nil, noon), noted("inner note", noon)})
	for _, part := range []string{"Customer filter", "Requester: I want a filter", "Assistant: Which screen?"} {
		if !strings.Contains(order, part) {
			t.Errorf("%q is missing", part)
		}
	}
	if strings.Contains(order, "inner note") {
		t.Error("system notes leak into the order")
	}
}
