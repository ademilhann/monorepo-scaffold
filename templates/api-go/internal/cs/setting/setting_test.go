package setting

import "testing"

func TestThePortHasADefault(t *testing.T) {
	nothing := func(string) string { return "" }
	if got := FromEnvironment(nothing, "1.0.0").Port; got != defaultPort {
		t.Errorf("got %q", got)
	}
}

func TestTheEnvironmentWins(t *testing.T) {
	always := func(string) string { return "9080" }
	if got := FromEnvironment(always, "1.0.0").Port; got != "9080" {
		t.Errorf("got %q", got)
	}
}
