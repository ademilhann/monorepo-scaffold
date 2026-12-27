package internal

import (
	"os/exec"
	"slices"
	"strings"
	"testing"
)

const module = "ms-requests/"

func TestTheInnerPackagesUseOnlyTheStandardLibrary(t *testing.T) {
	for _, inner := range []string{"internal/request", "internal/account"} {
		for _, used := range importsOf(t, inner) {
			if strings.HasPrefix(used, module) || strings.Contains(strings.Split(used, "/")[0], ".") {
				t.Errorf("%s must not import %s", inner, used)
			}
		}
	}
}

func TestTheOuterPackagesDoNotKnowEachOther(t *testing.T) {
	allowed := map[string][]string{
		"internal/store":  {"ms-requests/internal/request", "ms-requests/internal/account"},
		"internal/agent":  {"ms-requests/internal/request"},
		"internal/github": {"ms-requests/internal/request"},
		"internal/web":    {"ms-requests/internal/request", "ms-requests/internal/account"},
		"internal/push":   {"ms-requests/internal/request"},
		"internal/demo":   {"ms-requests/internal/request"},

		"internal/evaluation": {"ms-requests/internal/request"},
	}
	for outer, known := range allowed {
		for _, used := range importsOf(t, outer) {
			if strings.HasPrefix(used, module) && !slices.Contains(known, used) {
				t.Errorf("%s must not import %s", outer, used)
			}
		}
	}
}

func importsOf(t *testing.T, folder string) []string {
	t.Helper()
	output, err := exec.Command("go", "list", "-f", `{{join .Imports "\n"}}`, module+folder).Output()
	if err != nil {
		t.Fatal(err)
	}
	return strings.Fields(string(output))
}
