package text

import "testing"

func TestCleanKeepsOneSpaceBetweenWords(t *testing.T) {
	if got := Clean("  Ada \n Lovelace "); got != "Ada Lovelace" {
		t.Errorf("got %q", got)
	}
}
