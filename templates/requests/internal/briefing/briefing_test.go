package briefing

import (
	"strings"
	"testing"

	"sf-requests/internal/request"
)

var shop = Place{Repository: "/repository", Branch: "trunk", Rules: request.Rules{
	Product: "Shop", About: "It sells.", OpenPaths: []string{"code/shop/shop-ui/src/*"}, ClosedPaths: []string{"*/pom.xml"},
	Projects: []request.Project{{Name: "shop-ui", Title: "UI", Path: "code/shop/shop-ui", Stack: "react"}},
	Scopes:   []request.Scope{{Name: "shop-ui"}},
}}

func TestThePromptsNameTheProductAndItsRules(t *testing.T) {
	for name, text := range map[string]string{
		"chat": Chat(shop), "chat with tools": ChatWithCodeTools(shop), "lead": Lead(shop), "lead in CI": LeadInPipeline(shop, "the schema"), "reviewer": Reviewer(shop),
	} {
		if strings.Contains(text, "{{") || !strings.Contains(text, "Shop") {
			t.Errorf("%s: a value is missing in\n%s", name, text)
		}
	}
	for _, part := range []string{"shop-ui in code/shop/shop-ui: UI. Review rules: factory/roles/reviewer-react.md", "origin/trunk", "code/shop/shop-ui/src/*", "*/pom.xml"} {
		if !strings.Contains(Lead(shop), part) {
			t.Errorf("%q is missing in the prompt of the lead", part)
		}
	}
	if !strings.HasSuffix(strings.TrimSpace(LeadInPipeline(shop, "the schema")), "the schema") {
		t.Error("the lead in CI does not see what to hand over")
	}
}
