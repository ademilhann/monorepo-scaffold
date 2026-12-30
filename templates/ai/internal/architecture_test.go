package internal

import (
	"os/exec"
	"slices"
	"strings"
	"testing"
)

const root = "sf-ai/internal/"

var allowed = map[string][]string{
	"request": {},
	"account": {},
	"store":   {"request", "account"},
	"agent":   {"request"},
	"web":     {"request", "account"},
	"app":     {"request", "account", "store", "agent", "web"},
}

func TestDependenciesPointInward(t *testing.T) {
	for name, known := range allowed {
		for _, used := range importsOf(t, name) {
			inside, own := strings.CutPrefix(used, root)
			if own && !slices.Contains(known, inside) {
				t.Errorf("%s must not import %s", name, inside)
			}
			if vendor := strings.Contains(strings.Split(used, "/")[0], "."); vendor && len(known) == 0 {
				t.Errorf("%s must not import %s", name, used)
			}
		}
	}
}

func importsOf(t *testing.T, name string) []string {
	t.Helper()
	output, err := exec.Command("go", "list", "-f", `{{join .Imports "\n"}}`, root+name).Output()
	if err != nil {
		t.Fatal(err)
	}
	return strings.Fields(string(output))
}
