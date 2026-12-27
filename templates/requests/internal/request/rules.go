package request

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

const parentFolder = ".."

type Rules struct {
	Product            string    `json:"product"`
	About              string    `json:"about"`
	BranchPrefix       string    `json:"branchPrefix"`
	ManualStepsHeading string    `json:"manualStepsHeading"`
	LongestHeader      int       `json:"longestHeader"`
	Projects           []Project `json:"projects"`
	Scopes             []Scope   `json:"scopes"`
	OpenPaths          []string  `json:"openPaths"`
	ClosedPaths        []string  `json:"closedPaths"`
}

type Project struct {
	Name  string `json:"name"`
	Title string `json:"title"`
	Path  string `json:"path"`
	Stack string `json:"stack"`
}

type Scope struct {
	Name      string `json:"name"`
	HasScreen bool   `json:"hasScreen"`
}

func (r Rules) MayChange(file string) bool {
	if strings.Contains(file, parentFolder) || matchesAny(file, r.ClosedPaths) {
		return false
	}
	return matchesAny(file, r.OpenPaths)
}

func (r Rules) ScopeNames() []string {
	names := make([]string, len(r.Scopes))
	for i, scope := range r.Scopes {
		names[i] = scope.Name
	}
	return names
}

func (r Rules) check(outcome Outcome) error {
	scope, known := r.scope(outcome.Scope)
	switch {
	case !known:
		return errors.New("scope must be one of " + strings.Join(r.ScopeNames(), ", "))
	case len(outcome.Header()) > r.LongestHeader:
		return fmt.Errorf("type(scope): subject must fit in %d characters", r.LongestHeader)
	case scope.HasScreen && len(outcome.Screenshots) == 0:
		return errors.New("the change has a screen, add at least one screenshot")
	}
	return nil
}

func (r Rules) scope(name string) (Scope, bool) {
	position := slices.IndexFunc(r.Scopes, func(scope Scope) bool { return scope.Name == name })
	if position < 0 {
		return Scope{}, false
	}
	return r.Scopes[position], true
}

func matchesAny(file string, patterns []string) bool {
	return slices.ContainsFunc(patterns, func(pattern string) bool { return shellPattern(pattern).MatchString(file) })
}

func shellPattern(pattern string) *regexp.Regexp {
	var expression strings.Builder
	expression.WriteString(`(?s)\A`)
	for i := 0; i < len(pattern); i++ {
		switch letter := pattern[i]; letter {
		case '*':
			expression.WriteString(".*")
		case '?':
			expression.WriteString(".")
		case '[':
			end := strings.IndexByte(pattern[i:], ']')
			if end < 0 {
				expression.WriteString(`\[`)
				continue
			}
			expression.WriteString("[" + strings.Replace(pattern[i+1:i+end], "!", "^", 1) + "]")
			i += end
		default:
			expression.WriteString(regexp.QuoteMeta(string(letter)))
		}
	}
	return regexp.MustCompile(expression.String() + `\z`)
}
