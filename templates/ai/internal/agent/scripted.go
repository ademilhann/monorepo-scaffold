package agent

import (
	"context"

	"ms-ai/internal/request"
)

type Scripted struct{}

func (Scripted) Answer(_ context.Context, history []request.Message) (string, error) {
	return "Hello World. You wrote: " + history[len(history)-1].Text, nil
}
