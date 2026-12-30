package store

import (
	"testing"

	"sf-ai/internal/request"
)

func TestConversationsAreKeptApart(t *testing.T) {
	memory := NewMemory()
	if err := memory.Append(t.Context(), "one", request.Message{Role: request.Person, Text: "hi"}); err != nil {
		t.Fatal(err)
	}
	one, _ := memory.Messages(t.Context(), "one")
	two, _ := memory.Messages(t.Context(), "two")
	if len(one) != 1 || len(two) != 0 {
		t.Errorf("got %d and %d messages", len(one), len(two))
	}
}
