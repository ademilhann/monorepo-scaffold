package store

import (
	"context"
	"slices"
	"sync"

	"sf-ai/internal/request"
)

type Memory struct {
	lock          sync.Mutex
	conversations map[string][]request.Message
}

func NewMemory() *Memory {
	return &Memory{conversations: map[string][]request.Message{}}
}

func (m *Memory) Messages(_ context.Context, conversation string) ([]request.Message, error) {
	m.lock.Lock()
	defer m.lock.Unlock()
	return slices.Clone(m.conversations[conversation]), nil
}

func (m *Memory) Append(_ context.Context, conversation string, messages ...request.Message) error {
	m.lock.Lock()
	defer m.lock.Unlock()
	m.conversations[conversation] = append(m.conversations[conversation], messages...)
	return nil
}
