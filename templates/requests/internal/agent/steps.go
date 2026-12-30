package agent

import (
	"path"
	"regexp"
	"strings"

	"sf-requests/internal/request"
)

const productFolder = "code/"

var (
	checkCommand   = regexp.MustCompile(`\b(test|tests|vitest|jest|playwright|typecheck|tsc|eslint|lint|(arch|shared)-check|before-commit)\b`)
	prepareCommand = regexp.MustCompile(`\b(apt-get|npm (ci|install)|npx -y n|dockerd|docker (pull|tag|info))\b`)
)

func stepOf(tool string, input map[string]any) *request.Step {
	given := func(name string) string {
		value, _ := input[name].(string)
		return value
	}
	file := strings.TrimPrefix(strings.TrimPrefix(path.Clean(given("file_path")), mountPath+"/"), productFolder)
	switch tool {
	case "read":
		return &request.Step{Kind: request.StepRead, Detail: file}
	case "glob", "grep":
		return &request.Step{Kind: request.StepSearch, Detail: given("pattern")}
	case "write", "edit":
		return &request.Step{Kind: request.StepWrite, Detail: file}
	case "bash":
		command := strings.ReplaceAll(given("command"), mountPath, ".")
		return &request.Step{Kind: kindOf(command), Detail: command}
	}
	return nil
}

func kindOf(command string) request.StepKind {
	switch {
	case prepareCommand.MatchString(command):
		return request.StepPrepare
	case checkCommand.MatchString(command):
		return request.StepCheck
	}
	return request.StepCommand
}
