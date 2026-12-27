package agent

import (
	"strconv"

	"github.com/anthropics/anthropic-sdk-go/v2"

	"ms-requests/internal/request"
)

type toolConfig = anthropic.BetaManagedAgentsAgentToolConfigParamsUnion

func workingTools() anthropic.BetaAgentNewParamsToolUnion {
	return toolset()
}

func readingTools() anthropic.BetaAgentNewParamsToolUnion {
	return toolset(append(writingOff(), toolConfig{OfBash: &anthropic.BetaManagedAgentsBashToolConfigParams{Enabled: anthropic.Bool(false)}})...)
}

func writingOff() []toolConfig {
	return []toolConfig{
		{OfWrite: &anthropic.BetaManagedAgentsWriteToolConfigParams{Enabled: anthropic.Bool(false)}},
		{OfEdit: &anthropic.BetaManagedAgentsEditToolConfigParams{Enabled: anthropic.Bool(false)}},
	}
}

func toolset(configs ...toolConfig) anthropic.BetaAgentNewParamsToolUnion {
	return anthropic.BetaAgentNewParamsToolUnion{OfAgentToolset20260401: &anthropic.BetaManagedAgentsAgentToolset20260401Params{
		DefaultConfig: anthropic.BetaManagedAgentsAgentToolsetDefaultConfigParams{
			PermissionPolicy: anthropic.BetaManagedAgentsAgentToolsetDefaultConfigParamsPermissionPolicyUnion{
				OfAlwaysAllow: &anthropic.BetaManagedAgentsAlwaysAllowPolicyParam{},
			},
		},
		Configs: append(configs,
			toolConfig{OfWebFetch: &anthropic.BetaManagedAgentsWebFetchToolConfigParams{Enabled: anthropic.Bool(false)}},
			toolConfig{OfWebSearch: &anthropic.BetaManagedAgentsWebSearchToolConfigParams{Enabled: anthropic.Bool(false)}},
		),
	}}
}

func chatTools() []anthropic.BetaAgentNewParamsToolUnion {
	return []anthropic.BetaAgentNewParamsToolUnion{
		custom("ask_question", "Show the requester one question with options to tap. Their answer is the result of this call. Only one question can wait at a time.",
			fields{
				"question": text("The question, one topic, in plain words"),
				"options": array("Two to four answers to choose from", object(fields{
					"label":  text("The answer in a few words"),
					"detail": text("What choosing it means, one short sentence"),
				}, "label")),
				"recommended": map[string]any{"type": "integer", "description": "Index of the option you recommend, counted from 0"},
			}, "question", "options", "recommended"),
		custom("propose_summary", "Show the requester the finished summary for approval. Approval starts the development, so call it only when nothing important is open.",
			fields{
				"title":                text("The change in at most eight words"),
				"goal":                 text("Who needs it and why, one or two sentences"),
				"changes":              array("What will be different, one sentence each", text("")),
				"losses":               array("What goes away or works differently for someone, empty if nothing", text("")),
				"out_of_scope":         array("What was discussed and will not be done", text("")),
				"acceptance":           array("Sentences that can be checked on the screen", text("")),
				"notes_for_developers": array("Files, patterns and risks for the developers", text("")),
			}, "title", "goal", "changes", "losses", "out_of_scope", "acceptance", "notes_for_developers"),
		custom("suggest_closing", "Suggest closing the request because an existing way is enough or because it cannot be done here. The requester decides and their answer is the result of this call.",
			fields{"reason": text("Why, in one or two plain sentences")}, "reason"),
	}
}

func leadTools(rules request.Rules) []anthropic.BetaAgentNewParamsToolUnion {
	return []anthropic.BetaAgentNewParamsToolUnion{
		custom("report_progress", "Show the requester which phase the work is in.",
			fields{"text": text("One short plain sentence")}, "text"),
		custom("report_blocked", "Stop the work because the request cannot be built as approved. The requester sees the reason.",
			fields{"reason": text("What stands in the way and what the requester can do, in plain words, two or three sentences")}, "reason"),
		custom("submit_result", "Hand over the finished work. change.patch and every screenshot, the before pictures too, must already be in /mnt/session/outputs. The server checks them and answers with an error when something is wrong.",
			fields{
				"type":         map[string]any{"type": "string", "enum": []string{"feat", "fix", "refactor"}, "description": "Conventional commit type"},
				"scope":        map[string]any{"type": "string", "enum": rules.ScopeNames(), "description": "The unit that changed, or the project for code its units share, or all for more than one project"},
				"subject":      text("Commit subject: English, lowercase, imperative, no full stop. type(scope): subject fits in " + strconv.Itoa(rules.LongestHeader) + " characters"),
				"summary":      array("What changed for the user, one sentence each", text("")),
				"how_to_check": array("Steps to see it on the screen, in order", text("")),
				"tests":        array("Each gate you ran with its real result, and the new tests by name", text("")),
				"risks":        array("What the approver should look at closely, empty if nothing", text("")),
				"manual_steps": array("What a person must do before release, empty if nothing", text("")),
				"screenshots": array("The changed screens", object(fields{
					"file":    text("File name in /mnt/session/outputs, such as list.png"),
					"caption": text("What the picture shows"),
					"before":  text("File name of the same screen before the change, taken at the same size. Leave it out when the screen did not exist"),
				}, "file", "caption")),
			}, "type", "scope", "subject", "summary", "how_to_check", "tests", "risks", "manual_steps", "screenshots"),
	}
}

type fields map[string]any

func custom(name, description string, properties fields, required ...string) anthropic.BetaAgentNewParamsToolUnion {
	return anthropic.BetaAgentNewParamsToolUnion{OfCustom: &anthropic.BetaManagedAgentsCustomToolParams{
		Name: name, Description: description,
		InputSchema: anthropic.BetaManagedAgentsCustomToolInputSchemaParam{Properties: properties, Required: required},
	}}
}

func text(description string) map[string]any {
	schema := map[string]any{"type": "string"}
	if description != "" {
		schema["description"] = description
	}
	return schema
}

func array(description string, items map[string]any) map[string]any {
	return map[string]any{"type": "array", "description": description, "items": items}
}

func object(properties fields, required ...string) map[string]any {
	return map[string]any{"type": "object", "properties": properties, "required": required}
}
