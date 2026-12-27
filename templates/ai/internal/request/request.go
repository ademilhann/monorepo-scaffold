package request

import (
	"context"
	"errors"
	"strings"
)

type Role string

const (
	Person    Role = "user"
	Assistant Role = "assistant"
)

var (
	ErrEmptyMessage = errors.New("message-empty")
	ErrTooLong      = errors.New("message-too-long")
)

const maxMessageBytes = 20_000

type Message struct {
	Role Role
	Text string
}

type Store interface {
	Messages(ctx context.Context, conversation string) ([]Message, error)
	Append(ctx context.Context, conversation string, messages ...Message) error
}

type Agent interface {
	Answer(ctx context.Context, history []Message) (string, error)
}

type Service struct {
	Store Store
	Agent Agent
}

func (s Service) History(ctx context.Context, conversation string) ([]Message, error) {
	return s.Store.Messages(ctx, conversation)
}

func (s Service) Send(ctx context.Context, conversation, text string) (Message, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return Message{}, ErrEmptyMessage
	}
	if len(text) > maxMessageBytes {
		return Message{}, ErrTooLong
	}
	history, err := s.Store.Messages(ctx, conversation)
	if err != nil {
		return Message{}, err
	}
	question := Message{Role: Person, Text: text}
	answer, err := s.Agent.Answer(ctx, append(history, question))
	if err != nil {
		return Message{}, err
	}
	reply := Message{Role: Assistant, Text: answer}
	return reply, s.Store.Append(ctx, conversation, question, reply)
}
