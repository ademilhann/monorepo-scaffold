package request

import (
	"encoding/json"
	"fmt"
	"strings"
)

const (
	maxOrderAttachments = 10
	nothing             = "None"
)

func WorkOrder(r *Request, messages []Message) string {
	var order strings.Builder
	brief, _ := json.MarshalIndent(r.Brief, "", "  ")
	fmt.Fprintf(&order, "Build request %d. The requester approved this summary:\n\n%s\n\nThe conversation behind it:\n\n", r.ID, brief)
	for _, message := range messages {
		switch {
		case message.Author == User:
			fmt.Fprintf(&order, "Requester: %s\n", message.Text)
		case message.Author == Agent && (message.Kind == KindText || message.Kind == KindQuestion):
			fmt.Fprintf(&order, "Assistant: %s\n", message.Text)
		}
	}
	return order.String()
}

func attachmentsOf(messages []Message) []string {
	var attachments []string
	for _, message := range messages {
		if message.Author == User {
			attachments = append(attachments, message.attachments()...)
		}
	}
	return attachments[max(0, len(attachments)-maxOrderAttachments):]
}

func continuation(previous *Request, text string) string {
	var context strings.Builder
	fmt.Fprintf(&context, "%s\n\n(This continues request %d of the same product, which ended as %q. Do not ask again what it already settled.", text, previous.ID, previous.Status)
	if previous.Brief != nil {
		brief, _ := json.MarshalIndent(previous.Brief, "", "  ")
		fmt.Fprintf(&context, "\nIts approved summary:\n%s", brief)
	}
	if previous.Outcome != nil {
		fmt.Fprintf(&context, "\nWhat was delivered:\n%s", bullets(previous.Outcome.Summary))
	}
	return context.String() + ")"
}

func NewProposal(r *Request, patch []byte, rules Rules, siteURL string) Proposal {
	link := fmt.Sprintf("%s/requests/%d", siteURL, r.ID)
	return Proposal{
		Branch:  rules.BranchPrefix + fmt.Sprint(r.ID),
		Title:   r.Outcome.Header(),
		Body:    pullRequestBody(r, rules, link),
		Message: r.Outcome.Header() + "\n\nBuilt from request " + fmt.Sprint(r.ID) + ": " + link + "\n",
		Patch:   patch,
	}
}

func pullRequestBody(r *Request, rules Rules, link string) string {
	var body strings.Builder
	section := func(title string, lines ...string) {
		fmt.Fprintf(&body, "## %s\n\n%s\n\n", title, strings.Join(lines, "\n"))
	}
	section("Summary", "**"+r.Brief.Title+"**", "", r.Brief.Goal, "", bullets(r.Outcome.Summary))
	section("Scope", "`"+r.Outcome.Scope+"`", "", "Accepted when:", "", bullets(r.Brief.Acceptance))
	section("Attention", bullets(append(append([]string{}, r.Brief.Losses...), r.Outcome.Risks...)))
	section(rules.ManualStepsHeading, boxes(r.Outcome.ManualSteps))
	section("Deploy plan", "The release picks the changed units by itself. The version level comes from the commit type (`"+r.Outcome.Type+"`).")
	section("Tests", bullets(r.Outcome.Tests))
	section("Evidence", fmt.Sprintf("The requester, %s, saw the screenshots and approved the result: [request %d](%s)", r.OwnerName, r.ID, link), "", "How to try it:", "", bullets(r.Outcome.HowToCheck))
	section("Spec and plan", fmt.Sprintf("The conversation and the approved summary: [request %d](%s)", r.ID, link))
	return strings.TrimSpace(body.String()) + "\n"
}

func bullets(lines []string) string {
	return listed("- ", lines)
}

func boxes(lines []string) string {
	return listed("- [ ] ", lines)
}

func listed(mark string, lines []string) string {
	var list []string
	for _, line := range lines {
		if line = strings.Join(strings.Fields(line), " "); line != "" {
			list = append(list, mark+strings.ReplaceAll(line, "@", "@\u200b"))
		}
	}
	if len(list) == 0 {
		return nothing
	}
	return strings.Join(list, "\n")
}
