package agent

import (
	"fmt"
	"strings"

	"ms-requests/internal/request"
)

const reviewerRole = "factory/roles/reviewer-%s.md"

func filled(prompt string, config Config) string {
	rules := config.Rules
	return strings.NewReplacer(
		"{{product}}", rules.Product,
		"{{about}}", rules.About,
		"{{repository}}", mountPath,
		"{{branch}}", config.Branch,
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
