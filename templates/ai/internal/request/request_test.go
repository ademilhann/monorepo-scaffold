package request

import (
	"context"
	"errors"
	"strings"
	"testing"
)

type memory struct{ messages []Message }

func (m *memory) Messages(context.Context, string) ([]Message, error) { return m.messages, nil }

func (m *memory) Append(_ context.Context, _ string, messages ...Message) error {
	m.messages = append(m.messages, messages...)
	return nil
}

type answers struct {
	text string
	err  error
	seen int
}

func (a *answers) Answer(_ context.Context, history []Message) (string, error) {
	a.seen = len(history)
	return a.text, a.err
}

func TestTheAgentSeesTheWholeConversation(t *testing.T) {
	agent := &answers{text: "Hello World"}
	service := Service{Store: &memory{}, Agent: agent}
	for range 2 {
		if reply, err := service.Send(t.Context(), "one", " hi "); err != nil || reply.Text != "Hello World" {
			t.Fatalf("got %q, %v", reply.Text, err)
		}
	}
	if agent.seen != 3 {
		t.Errorf("the agent saw %d messages", agent.seen)
	}
}

func TestAFailedAnswerKeepsNothing(t *testing.T) {
	store := &memory{}
	service := Service{Store: store, Agent: &answers{err: errors.New("down")}}
	if _, err := service.Send(t.Context(), "one", "hi"); err == nil {
		t.Error("the failure was hidden")
	}
	if len(store.messages) != 0 {
		t.Errorf("kept %d messages", len(store.messages))
	}
}

func TestAMessageHasALimit(t *testing.T) {
	service := Service{Store: &memory{}, Agent: &answers{}}
	if _, err := service.Send(t.Context(), "one", " \n"); !errors.Is(err, ErrEmptyMessage) {
		t.Errorf("got %v", err)
	}
	if _, err := service.Send(t.Context(), "one", strings.Repeat("a", maxMessageBytes+1)); !errors.Is(err, ErrTooLong) {
		t.Errorf("got %v", err)
	}
}
