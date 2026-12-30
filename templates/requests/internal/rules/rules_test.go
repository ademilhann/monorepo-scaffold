package rules

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"sf-requests/internal/repotest"
)

func TestTheRulesNameARepositoryAndSomethingToChange(t *testing.T) {
	file, err := Read()
	if err != nil {
		t.Fatal(err)
	}
	if file.Repository.Owner == "" || file.Repository.Name == "" || file.Repository.Branch == "" || len(file.Repository.Approvers) == 0 {
		t.Errorf("repository %+v", file.Repository)
	}
	if file.Rules.Product == "" || file.Rules.BranchPrefix == "" || file.Rules.LongestHeader == 0 || len(file.Rules.OpenPaths) == 0 || len(file.Rules.Scopes) == 0 {
		t.Errorf("rules %+v", file.Rules)
	}
}

func TestTheRulesAreTheOnesTheReleaseGateEnforces(t *testing.T) {
	root := repotest.Root(t)
	skipUnlessListed(t, root)
	file, err := Read()
	if err != nil {
		t.Fatal(err)
	}
	files := filesAround(file.Rules.OpenPaths)
	gate := exec.Command("bash", filepath.Join(root, "scripts/ci/release-gate.sh"), "out-of-scope", file.Rules.BranchPrefix+"1")
	gate.Stdin = strings.NewReader(strings.Join(files, "\n") + "\n")
	refused, err := gate.Output()
	if err != nil {
		t.Fatal(err)
	}
	outside := map[string]bool{}
	for _, file := range strings.Fields(string(refused)) {
		outside[file] = true
	}
	for _, path := range files {
		if file.Rules.MayChange(path) == outside[path] {
			t.Errorf("%s: open here %v, refused by the gate %v", path, file.Rules.MayChange(path), outside[path])
		}
	}
}

func skipUnlessListed(t *testing.T, root string) {
	t.Helper()
	here, err := filepath.Abs("../..")
	if err != nil {
		t.Fatal(err)
	}
	project, err := filepath.Rel(root, here)
	if err != nil {
		t.Fatal(err)
	}
	factory, err := os.ReadFile(filepath.Join(root, "factory.yml"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(factory), project) {
		t.Skip("factory.yml does not list this project")
	}
}

func filesAround(patterns []string) []string {
	files := []string{"Makefile", "factory.yml", ".github/workflows/a.yml", "scripts/ci/release-gate.sh", "doc/guide/a.md"}
	for _, pattern := range patterns {
		folder := strings.TrimSuffix(pattern, "*")
		files = append(files,
			folder+"a.ts", folder+"a/b.kt", folder+"../a.ts", folder+"a..b.ts", folder+"ArchitectureTest.kt",
			strings.TrimSuffix(folder, "/")+"s/a.ts", "other/"+folder+"a.ts")
	}
	return files
}
