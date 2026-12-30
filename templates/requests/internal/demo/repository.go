package demo

import (
	"context"
	"sync"
	"time"

	"sf-requests/internal/request"
)

type Repository struct {
	mu        sync.Mutex
	liveAfter time.Duration
	opened    map[int]time.Time
}

func NewRepository(liveAfter time.Duration) *Repository {
	return &Repository{liveAfter: liveAfter, opened: map[int]time.Time{}}
}

func (r *Repository) Check(context.Context, []byte) error {
	return nil
}

func (r *Repository) Propose(context.Context, request.Proposal) (request.Pull, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	number := len(r.opened) + 1
	r.opened[number] = time.Now()
	return request.Pull{Number: number, URL: "https://example.com/demo"}, nil
}

func (r *Repository) Track(_ context.Context, number int) (request.PullState, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if time.Since(r.opened[number]) < r.liveAfter {
		return request.PullOpen, nil
	}
	return request.PullLive, nil
}
