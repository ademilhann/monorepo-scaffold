package internal

import (
	"io/fs"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

const root = "sf-api/internal/"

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

var homes = map[string]string{
	"_command_handler": "/domain/command/handler/",
	"_command":         "/domain/command/",
	"_repo":            "/domain/repo/",
	"_criteria":        "/domain/repo/criteria/",
	"_query_service":   "/domain/service/",
	"_client":          "/domain/client/",
	"_dao":             "/infrastructure/",
	"_client_impl":     "/infrastructure/client/",
	"_controller":      "/rest/controller/",
	"_manager":         "/rest/manager/",
	"_req":             "/rest/dto/req/",
	"_response":        "/rest/dto/resp/",
	"_converter":       "/rest/dto/converter/",
	"_listener":        "/listener/",
}

var unknownTo = map[string][]string{
	"domain":         {"infrastructure", "rest", "listener", "job"},
	"infrastructure": {"rest", "listener", "job"},
	"rest":           {"infrastructure", "listener", "job"},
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

func TestSlicesReachEachOtherThroughAClientOrAMessageOnly(t *testing.T) {
	for name, imports := range packages(t) {
		if ring := first(name); ring != "cs" && ring != "iam" && ring != "modules" {
			continue
		}
		for _, used := range own(imports) {
			if first(used) == first(name) && slice(used) != slice(name) && !isBridge(name, used) {
				t.Errorf("%s must not import %s; declare a port in the domain", name, used)
			}
		}
	}
}

func TestTheLayersOfASliceStayApart(t *testing.T) {
	for name, imports := range packages(t) {
		if first(name) != "modules" {
			continue
		}
		for _, used := range own(imports) {
			if first(used) == "modules" && slices.Contains(unknownTo[layer(name)], layer(used)) {
				t.Errorf("%s must not import %s", name, used)
			}
		}
	}
}

func TestAControllerOnlyKnowsItsManager(t *testing.T) {
	for name, imports := range packages(t) {
		if !strings.HasSuffix(name, "/rest/controller") {
			continue
		}
		for _, used := range own(imports) {
			if layer(used) == "domain" {
				t.Errorf("%s must not import %s; go through the manager", name, used)
			}
		}
	}
}

func TestTheBffNeverReadsThePersistence(t *testing.T) {
	for name, imports := range packages(t) {
		if first(name) != "bff" {
			continue
		}
		for _, used := range own(imports) {
			if layer(used) == "infrastructure" || strings.Contains(used, "/domain/repo") {
				t.Errorf("%s must not import %s", name, used)
			}
		}
	}
}

func TestADomainNamesNoFramework(t *testing.T) {
	for name, imports := range packages(t) {
		if layer(name) != "domain" {
			continue
		}
		for _, used := range imports {
			vendor := strings.Contains(strings.Split(used, "/")[0], ".")
			if vendor || strings.HasPrefix(used, "net/") || strings.HasPrefix(used, "database/") {
				t.Errorf("%s must not import %s", name, used)
			}
		}
	}
}

func TestTheNameOfAFileSaysWhereItLives(t *testing.T) {
	err := filepath.WalkDir("modules", func(file string, _ fs.DirEntry, err error) error {
		name := strings.TrimSuffix(filepath.ToSlash(file), "_test.go")
		for ending, home := range homes {
			if strings.HasSuffix(strings.TrimSuffix(name, ".go"), ending) && !strings.Contains(name, home) {
				t.Errorf("%s belongs in %s", file, home)
			}
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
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

func isBridge(name, used string) bool {
	throughClient := strings.HasSuffix(name, "/infrastructure/client") && layer(used) == "domain"
	throughMessage := layer(name) == "listener" && strings.HasSuffix(used, "/domain/event")
	return throughClient || throughMessage
}

func layer(name string) string {
	parts := strings.Split(name, "/")
	if len(parts) < 3 {
		return ""
	}
	return parts[2]
}

func slice(name string) string {
	return strings.Join(strings.Split(name, "/")[:2], "/")
}
