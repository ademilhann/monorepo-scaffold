package duo

import (
	"context"
	"errors"
	"testing"
	"time"

	"sf-requests/internal/request"
)

type partner struct {
	name string
	seen []string
}

func (p *partner) Start(context.Context, string) (string, error) { return "1", nil }
func (p *partner) Send(_ context.Context, session string, _ request.Outgoing, _ []request.Attachment) error {
	p.seen = append(p.seen, "send "+session)
	return nil
}
func (p *partner) Read(_ context.Context, session string, _ time.Time) (request.Feed, error) {
	p.seen = append(p.seen, "read "+session)
	return request.Feed{}, nil
}
func (p *partner) Interrupt(context.Context, string) error { return nil }
func (p *partner) Outputs(_ context.Context, session string) (map[string]string, error) {
	return map[string]string{"of": session}, nil
}
func (p *partner) Download(context.Context, string) ([]byte, error) { return nil, nil }

func TestEverySessionGoesToTheOneThatStartedIt(t *testing.T) {
	chat, build := &partner{}, &partner{}
	var agents request.Agents = Agents{Chat: chat, Build: build}
	asking, _ := agents.StartChat(t.Context(), "a")
	working, _ := agents.StartBuild(t.Context(), "b")
	for _, session := range []string{asking, working, working} {
		if err := agents.Send(t.Context(), session, request.Outgoing{}, nil); err != nil {
			t.Fatal(err)
		}
	}
	if asking == working || len(chat.seen) != 1 || chat.seen[0] != "send 1" || len(build.seen) != 2 {
		t.Errorf("sessions %s and %s, chat saw %v, build saw %v", asking, working, chat.seen, build.seen)
	}
	if outputs, _ := agents.Outputs(t.Context(), working); outputs["of"] != "1" {
		t.Errorf("outputs %v", outputs)
	}
	if _, err := agents.Read(t.Context(), "sesn_of_another_provider", time.Time{}); !errors.Is(err, errUnknownSession) {
		t.Errorf("got %v", err)
	}
}
