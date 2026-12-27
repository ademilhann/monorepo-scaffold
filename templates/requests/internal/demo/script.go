package demo

import "ms-requests/internal/request"

const scope = "ms-ui-admin"

type step struct {
	text  string
	tool  string
	input any
	step  *request.Step
}

func chatTurn(turn int) []step {
	switch turn {
	case 0:
		return []step{
			{text: "Hello! I understand: you want cancelled orders kept apart in the order list."},
			{tool: "ask_question", input: request.Question{
				Text: "You can already see only the cancelled orders by choosing a status on the Orders screen. Is that enough?",
				Options: []request.Option{
					{Label: "No, keep them out of the list", Detail: "The list opens without cancelled orders."},
					{Label: "Yes, that is enough", Detail: "You keep choosing the status yourself."},
				},
			}},
		}
	case 1:
		return []step{{tool: "ask_question", input: request.Question{
			Text: "Seeing cancelled orders will then take one more click. Is that a problem for anyone who uses them?",
			Options: []request.Option{
				{Label: "No problem", Detail: "We tick the box when we need them."},
				{Label: "Accounting looks at them daily", Detail: "We think of a separate way for them."},
			},
		}}}
	default:
		return []step{{tool: "propose_summary", input: request.Brief{
			Title:      "Hide cancelled orders from the list at first",
			Goal:       "The sales team sees only orders that are in progress.",
			Changes:    []string{"The Orders screen opens without cancelled orders.", "A box “Show cancelled orders” is added."},
			Losses:     []string{"Seeing a cancelled order takes one more click."},
			OutOfScope: []string{"The customer screen stays as it is."},
			Acceptance: []string{"The list shows no cancelled order when it opens.", "Ticking the box adds the cancelled orders."},
			Notes:      []string{"Demo"},
		}}}
	}
}

func buildTurn(turn int) []step {
	result := step{tool: "submit_result", input: request.Outcome{
		Type: "feat", Scope: scope, Subject: "hide cancelled orders from the order list",
		Summary:     []string{"The Orders screen now opens without cancelled orders.", "The box “Show cancelled orders” brings them back."},
		HowToCheck:  []string{"Open the Orders screen: no cancelled order shows.", "Tick the box: the cancelled orders appear."},
		Tests:       []string{"Demo"},
		Screenshots: []request.Screenshot{{File: pictureFile, Before: beforeFile, Caption: "The Orders screen with the new box"}},
	}}
	if turn > 0 {
		return []step{{tool: "report_progress", input: map[string]string{"text": "Your change is being made."}}, result}
	}
	return []step{
		{tool: "report_progress", input: map[string]string{"text": "Looking at the Orders screen."}},
		{step: &request.Step{Kind: request.StepPrepare, Detail: "npm ci"}},
		{step: &request.Step{Kind: request.StepRead, Detail: "ms-ui/src/ui/admin/OrdersPage.tsx"}},
		{step: &request.Step{Kind: request.StepSearch, Detail: "CANCELLED"}},
		{step: &request.Step{Kind: request.StepWrite, Detail: "ms-ui/src/ui/admin/OrdersPage.tsx"}},
		{tool: "report_progress", input: map[string]string{"text": "The change is written and the checks are running."}},
		{step: &request.Step{Kind: request.StepCheck, Detail: "make ms-ui-before-commit"}},
		{step: &request.Step{Kind: request.StepReview}},
		result,
	}
}
