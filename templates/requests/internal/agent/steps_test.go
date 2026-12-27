package agent

import (
	"testing"

	"ms-requests/internal/request"
)

func TestToolUsesBecomeSteps(t *testing.T) {
	for _, one := range []struct {
		tool, field, value string
		want               request.Step
	}{
		{"read", "file_path", "/workspace/repository/CLAUDE.md", request.Step{Kind: request.StepRead, Detail: "CLAUDE.md"}},
		{"edit", "file_path", "/workspace/repository/code/shop/shop-api/a.kt", request.Step{Kind: request.StepWrite, Detail: "shop/shop-api/a.kt"}},
		{"grep", "pattern", "cancelled", request.Step{Kind: request.StepSearch, Detail: "cancelled"}},
		{"bash", "command", "cd /workspace/repository && make shop-api-arch-check", request.Step{Kind: request.StepCheck, Detail: "cd . && make shop-api-arch-check"}},
		{"bash", "command", "npm ci", request.Step{Kind: request.StepPrepare, Detail: "npm ci"}},
		{"bash", "command", "git status", request.Step{Kind: request.StepCommand, Detail: "git status"}},
		{"bash", "command", "cat latest.log", request.Step{Kind: request.StepCommand, Detail: "cat latest.log"}},
	} {
		if got := stepOf(one.tool, map[string]any{one.field: one.value}); got == nil || *got != one.want {
			t.Errorf("%s %q: got %+v", one.tool, one.value, got)
		}
	}
	if got := stepOf("list_agents", nil); got != nil {
		t.Errorf("an unknown tool became %+v", got)
	}
}
