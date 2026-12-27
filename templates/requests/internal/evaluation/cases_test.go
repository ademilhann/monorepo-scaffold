package evaluation

import (
	"os"
	"strings"
	"testing"
)

func repositoryCases(t *testing.T) Cases {
	t.Helper()
	file, err := os.Open("../../eval/cases.json")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	cases, err := ReadCases(file)
	if err != nil {
		t.Fatal(err)
	}
	return cases
}

func TestHalfOfTheCasesChangeSomethingThatExists(t *testing.T) {
	cases := repositoryCases(t)
	if len(cases.Chat) == 0 || len(cases.Build) == 0 {
		t.Fatalf("found %d chat and %d build cases", len(cases.Chat), len(cases.Build))
	}
	changes := map[string]int{}
	for _, c := range cases.Chat {
		if c.Change {
			changes["chat"]++
		}
	}
	for _, c := range cases.Build {
		if c.Change {
			changes["build"]++
		}
	}
	if 2*changes["chat"] != len(cases.Chat) || 2*changes["build"] != len(cases.Build) {
		t.Fatalf("changes to existing features: %v", changes)
	}
}

func TestACaseWithoutFactsIsRefused(t *testing.T) {
	_, err := ReadCases(strings.NewReader(`{"chat":[{"name":"a","opening":"b","ending":"summary","must_cover":["c"]}]}`))
	if err == nil {
		t.Fatal("accepted a case without facts")
	}
}

func TestOnlyKeepsTheNamedCases(t *testing.T) {
	cases := repositoryCases(t)
	chosen, err := cases.Only([]string{"fix-live-data", "build-greet-by-name"})
	if err != nil {
		t.Fatal(err)
	}
	if len(chosen.Chat) != 1 || len(chosen.Build) != 1 {
		t.Fatalf("kept %d and %d", len(chosen.Chat), len(chosen.Build))
	}
	if _, err := cases.Only([]string{"unknown"}); err == nil {
		t.Fatal("accepted an unknown name")
	}
}
