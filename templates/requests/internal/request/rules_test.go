package request

import (
	"strings"
	"testing"
)

func testRules() Rules {
	return Rules{
		Product: "Shop", BranchPrefix: "agent/request-", ManualStepsHeading: "Manual steps", LongestHeader: 72,
		Scopes:      []Scope{{Name: "shop-api"}, {Name: "shop-ui-admin", HasScreen: true}},
		OpenPaths:   []string{"code/shop/shop-ui/src/*", "doc/superpowers/*"},
		ClosedPaths: []string{"*/ArchitectureTest.kt", "*/eslint.config.*"},
	}
}

func TestARequestMayChangeOnlyTheOpenPaths(t *testing.T) {
	for file, want := range map[string]bool{
		"code/shop/shop-ui/src/a/b.ts":              true,
		"doc/superpowers/specs/a.md":                true,
		"code/shop/shop-ui/srcs/a.ts":               false,
		"code/shop/shop-ui/package.json":            false,
		"code/shop/shop-ui/src/ArchitectureTest.kt": false,
		"code/shop/shop-ui/src/eslint.config.js":    false,
		"code/shop/shop-ui/src/../package.json":     false,
		"other/code/shop/shop-ui/src/a.ts":          false,
		"Makefile":                                  false,
	} {
		if got := testRules().MayChange(file); got != want {
			t.Errorf("%s: got %v", file, got)
		}
	}
}

func TestAPatternWorksAsInTheShell(t *testing.T) {
	for _, one := range []struct {
		pattern, file string
		want          bool
	}{
		{"*.y*ml", "a/b.yaml", true},
		{"a.b", "axb", false},
		{"a?c", "abc", true},
		{"*[Ss]ecret*", "k8s/Secret.yml", true},
		{"[!a]b", "ab", false},
		{"a[b", "a[b", true},
	} {
		if got := matchesAny(one.file, []string{one.pattern}); got != one.want {
			t.Errorf("%s on %s: got %v", one.pattern, one.file, got)
		}
	}
}

func TestAResultHasToFitTheRulesOfTheRepository(t *testing.T) {
	fine := validOutcome()
	fine.Screenshots = []Screenshot{{File: "a.png"}}
	if err := testRules().check(fine); err != nil {
		t.Fatal(err)
	}
	for name, spoil := range map[string]func(*Outcome){
		"unknown scope": func(o *Outcome) { o.Scope = "k8s" },
		"too long":      func(o *Outcome) { o.Subject = strings.Repeat("a", 72) },
		"no screenshot": func(o *Outcome) { o.Screenshots = nil },
	} {
		broken := fine
		spoil(&broken)
		if testRules().check(broken) == nil {
			t.Errorf("%s was accepted", name)
		}
	}
	unseen := fine
	unseen.Scope, unseen.Screenshots = "shop-api", nil
	if err := testRules().check(unseen); err != nil {
		t.Errorf("a change without a screen needs no picture: %v", err)
	}
}
