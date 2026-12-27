package demo

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sync"
	"time"

	"ms-requests/internal/request"
)

const (
	demoCents   = 12
	pictureFile = "list.png"
	beforeFile  = "list-before.png"
	patchFile   = "change.patch"
)

type Agents struct {
	mu       sync.Mutex
	pace     time.Duration
	sessions map[string]*session
	entries  int
}

type session struct {
	building bool
	turn     int
	question string
	entries  []request.Entry
}

func NewAgents(pace time.Duration) *Agents {
	return &Agents{pace: pace, sessions: map[string]*session{}}
}

func (a *Agents) StartChat(context.Context, string) (string, error) {
	return a.start(false), nil
}

func (a *Agents) StartBuild(context.Context, string) (string, error) {
	return a.start(true), nil
}

func (a *Agents) start(building bool) string {
	a.mu.Lock()
	defer a.mu.Unlock()
	id := fmt.Sprintf("demo-%d", time.Now().UnixNano())
	a.sessions[id] = &session{building: building}
	return id
}

func (a *Agents) Send(_ context.Context, id string, outgoing request.Outgoing, _ []request.Attachment) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	current, err := a.find(id)
	if err != nil {
		return err
	}
	if outgoing.CallID != "" && outgoing.CallID != current.question {
		return nil
	}
	current.question = ""
	steps := chatTurn(current.turn)
	if current.building {
		steps = buildTurn(current.turn)
	}
	current.turn++
	at := time.Now()
	for _, step := range steps {
		at = at.Add(a.pace)
		a.entries++
		entry := request.Entry{ID: fmt.Sprintf("%s-%d", id, a.entries), At: at, Text: step.text, Step: step.step}
		if step.tool != "" {
			input, _ := json.Marshal(step.input)
			entry.Call = &request.Call{Name: step.tool, Input: input}
		}
		if step.tool == "ask_question" {
			current.question = entry.ID
		}
		current.entries = append(current.entries, entry)
	}
	return nil
}

func (a *Agents) Read(_ context.Context, id string, since time.Time) (request.Feed, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	current, err := a.find(id)
	if err != nil {
		return request.Feed{State: request.SessionBroken}, nil
	}
	now := time.Now()
	feed := request.Feed{State: request.SessionEnded, Cents: int64(current.turn) * demoCents}
	if current.question != "" {
		feed.State = request.SessionWaiting
	}
	for _, entry := range current.entries {
		if entry.At.After(now) {
			feed.State = request.SessionRunning
			break
		}
		if !entry.At.Before(since) {
			feed.Entries = append(feed.Entries, entry)
		}
	}
	return feed, nil
}

func (a *Agents) Interrupt(context.Context, string) error {
	return nil
}

func (a *Agents) Outputs(context.Context, string) (map[string]string, error) {
	return map[string]string{patchFile: patchFile, pictureFile: pictureFile, beforeFile: beforeFile}, nil
}

func (a *Agents) Download(_ context.Context, fileID string) ([]byte, error) {
	switch fileID {
	case beforeFile:
		return samplePicture(false)
	case pictureFile:
		return samplePicture(true)
	case patchFile:
		return []byte("demo patch"), nil
	}
	return nil, errors.New("unknown demo file " + fileID)
}

func (a *Agents) find(id string) (*session, error) {
	current, known := a.sessions[id]
	if !known {
		return nil, errors.New("the demo forgot this session when it restarted")
	}
	return current, nil
}
