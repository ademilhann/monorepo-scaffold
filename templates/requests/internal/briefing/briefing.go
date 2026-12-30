package briefing

import (
	_ "embed"
	"fmt"
	"strings"

	"sf-requests/internal/request"
)

const reviewerRole = "factory/roles/reviewer-%s.md"

var (
	//go:embed prompts/chat.md
	chat string
	//go:embed prompts/lead.md
	lead string
	//go:embed prompts/reviewer.md
	reviewer string
	//go:embed prompts/code-tools.md
	codeTools string
	//go:embed prompts/ci.md
	pipeline string
)

type Place struct {
	Repository string
	Branch     string
	Rules      request.Rules
}

func Chat(place Place) string {
	return filled(chat, place)
}

func ChatWithCodeTools(place Place) string {
	return filled(chat+"\n"+codeTools, place)
}

func Lead(place Place) string {
	return filled(lead, place)
}

func LeadInPipeline(place Place, answers string) string {
	return strings.ReplaceAll(filled(lead+"\n"+pipeline, place), "{{answers}}", answers)
}

func Reviewer(place Place) string {
	return filled(reviewer, place)
}

func filled(prompt string, place Place) string {
	rules := place.Rules
	return strings.NewReplacer(
		"{{product}}", rules.Product,
		"{{about}}", rules.About,
		"{{repository}}", place.Repository,
		"{{branch}}", place.Branch,
		"{{projects}}", projectList(rules.Projects),
		"{{open paths}}", strings.Join(rules.OpenPaths, ", "),
		"{{closed paths}}", strings.Join(rules.ClosedPaths, ", "),
	).Replace(prompt)
}

func projectList(projects []request.Project) string {
	lines := make([]string, len(projects))
	for i, project := range projects {
		lines[i] = fmt.Sprintf("- %s in %s: %s. Review rules: "+reviewerRole, project.Name, project.Path, project.Title, project.Stack)
	}
	return strings.Join(lines, "\n")
}
