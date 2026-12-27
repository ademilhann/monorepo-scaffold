package internal

import (
	"os/exec"
	"slices"
	"strings"
	"testing"
)

const root = "ms-api/internal/"

var allowed = map[string][]string{
	"tech":    {},
	"tool":    {"tech"},
	"cs":      {"tech", "tool"},
	"iam":     {"tech", "tool"},
	"modules": {"tech", "tool", "cs", "iam"},
	"api":     {"tech", "tool", "cs", "iam", "modules"},
	"bff":     {"tech", "tool", "cs", "iam", "modules"},
	"app":     {"tech", "tool", "cs", "iam", "modules", "api", "bff"},
}

func TestDependenciesPointInward(t *testing.T) {
	for name, imports := range packages(t) {
		ring := first(name)
		for _, used := range own(imports) {
			if first(used) != ring && !slices.Contains(allowed[ring], first(used)) {
				t.Errorf("%s must not import %s", name, used)
			}
		}
	}
}

func TestSlicesDoNotReachIntoEachOther(t *testing.T) {
	for name, imports := range packages(t) {
		if ring := first(name); ring != "cs" && ring != "iam" && ring != "modules" {
			continue
		}
		for _, used := range own(imports) {
			if first(used) == first(name) && slice(used) != slice(name) {
				t.Errorf("%s must not import %s; declare a port in the domain", name, used)
			}
		}
	}
}

func TestADomainNamesNoFramework(t *testing.T) {
	for name, imports := range packages(t) {
		if !strings.HasSuffix(name, "/domain") {
			continue
		}
		for _, used := range imports {
			vendor := strings.Contains(strings.Split(used, "/")[0], ".")
			outer := strings.HasSuffix(used, "/infrastructure") || strings.HasSuffix(used, "/rest")
			if vendor || outer || strings.HasPrefix(used, "net/") || strings.HasPrefix(used, "database/") {
				t.Errorf("%s must not import %s", name, used)
			}
		}
	}
}

func packages(t *testing.T) map[string][]string {
	t.Helper()
	output, err := exec.Command("go", "list", "-f", `{{.ImportPath}} {{join .Imports " "}}`, "./...").Output()
	if err != nil {
		t.Fatal(err)
	}
	found := map[string][]string{}
	for line := range strings.Lines(string(output)) {
		fields := strings.Fields(line)
		if name, inside := strings.CutPrefix(fields[0], root); inside {
			found[name] = fields[1:]
		}
	}
	if len(found) == 0 {
		t.Fatal("no package was found")
	}
	return found
}

func own(imports []string) []string {
	var used []string
	for _, name := range imports {
		if inside, found := strings.CutPrefix(name, root); found {
			used = append(used, inside)
		}
	}
	return used
}

func first(name string) string {
	return strings.Split(name, "/")[0]
}

func slice(name string) string {
	return strings.Join(strings.Split(name, "/")[:2], "/")
}
