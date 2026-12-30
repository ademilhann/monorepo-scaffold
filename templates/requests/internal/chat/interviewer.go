package chat

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"sf-requests/internal/briefing"
	"sf-requests/internal/request"
)

const pauseAfterFailure = 10 * time.Second

type Sessions interface {
	Session(ctx context.Context, id string) ([]byte, error)
	SaveSession(ctx context.Context, id string, state []byte) error
}

type Config struct {
	Provider Provider
	Key      string
	Place    briefing.Place
	Limit    int64
	Pause    time.Duration
}

type Interviewer struct {
	life     context.Context
	config   Config
	model    model
	code     Code
	sessions Sessions
	tools    []tool
	offered  []string
	mu       sync.Mutex
	busy     map[string]bool
}

func New(life context.Context, config Config, code Code, sessions Sessions) *Interviewer {
	if config.Pause == 0 {
		config.Pause = pauseAfterFailure
	}
	asking := briefing.ChatTools()
	names := make([]string, len(asking))
	for i, one := range asking {
		names[i] = one.Name
	}
	return &Interviewer{
		life: life, config: config, code: code, sessions: sessions, busy: map[string]bool{}, offered: names,
		model: model{provider: config.Provider, key: config.Key, http: &http.Client{Timeout: answerTimeout}},
		tools: offered(append(codeTools(), asking...)),
	}
}

func (i *Interviewer) Start(ctx context.Context, _ string) (string, error) {
	id := rand.Text()
	first := session{Messages: []message{written(systemRole, briefing.ChatWithCodeTools(i.config.Place))}, Open: map[string]string{}}
	return id, i.save(ctx, id, &first)
}

func (i *Interviewer) Send(ctx context.Context, id string, outgoing request.Outgoing, attachments []request.Attachment) error {
	for _, attachment := range attachments {
		if attachment.Type == request.PDF {
			return fmt.Errorf("%w: this model reads no PDF", request.ErrAttachmentRefused)
		}
	}
	_, err := i.change(ctx, id, func(s *session) { s.hear(outgoing, attachments) })
	return err
}

func (i *Interviewer) Read(ctx context.Context, id string, since time.Time) (request.Feed, error) {
	i.mu.Lock()
	defer i.mu.Unlock()
	s, err := i.load(ctx, id)
	if err != nil {
		return request.Feed{}, err
	}
	feed := request.Feed{State: s.state(i.config.Limit), Cents: s.cents()}
	for _, entry := range s.Entries {
		if !entry.At.Before(since) {
			feed.Entries = append(feed.Entries, entry)
		}
	}
	if feed.State == request.SessionRunning && !i.busy[id] && i.life.Err() == nil {
		i.busy[id] = true
		go i.think(id)
	}
	return feed, nil
}

func (i *Interviewer) Interrupt(ctx context.Context, id string) error {
	_, err := i.change(ctx, id, func(s *session) { s.Rounds, s.Inbox = maxRounds, nil })
	return err
}

func (i *Interviewer) think(id string) {
	defer func() {
		i.mu.Lock()
		defer i.mu.Unlock()
		delete(i.busy, id)
	}()
	for {
		goesOn, err := i.round(id)
		if err != nil {
			slog.Error("the model could not answer", "session", id, "error", err)
			select {
			case <-i.life.Done():
				return
			case <-time.After(i.config.Pause):
			}
		}
		if !goesOn || i.life.Err() != nil {
			return
		}
	}
}

func (i *Interviewer) round(id string) (bool, error) {
	due := false
	s, err := i.change(i.life, id, func(s *session) {
		if due = s.isDue(i.config.Limit); due {
			s.takeInbox()
		}
	})
	if err != nil || !due {
		return false, err
	}
	answer, used, problem := i.model.ask(i.life, s.Messages, i.tools)
	results := map[int]message{}
	if problem == nil {
		results = i.lookUp(answer.calls())
	}
	s, err = i.change(i.life, id, func(s *session) {
		s.charge(used, i.config.Provider.Price)
		if problem != nil {
			s.Failures++
			return
		}
		s.Failures = 0
		s.Rounds++
		i.take(id, s, answer, results)
	})
	if err != nil {
		return false, err
	}
	return s.isDue(i.config.Limit), problem
}

func (i *Interviewer) lookUp(calls []toolCall) map[int]message {
	results := map[int]message{}
	for at, call := range calls {
		switch _, reads := readers[call.Function.Name]; {
		case reads:
			results[at] = answered(call.ID, look(i.life, i.code, call.Function.Name, call.Function.Arguments))
		case !slices.Contains(i.offered, call.Function.Name):
			results[at] = answered(call.ID, unknownTool)
		case !json.Valid([]byte(call.Function.Arguments)):
			results[at] = answered(call.ID, notJSON)
		}
	}
	return results
}

func (i *Interviewer) take(id string, s *session, answer message, results map[int]message) {
	now := time.Now()
	s.Messages = append(s.Messages, answer)
	if text := strings.TrimSpace(answer.text()); text != "" {
		s.addEntry(id, request.Entry{Text: text}, now)
	}
	for at, call := range answer.calls() {
		if result, done := results[at]; done {
			s.Messages = append(s.Messages, result)
			continue
		}
		entry := s.addEntry(id, request.Entry{Call: &request.Call{Name: call.Function.Name, Input: json.RawMessage(call.Function.Arguments)}}, now)
		s.Open[entry] = call.ID
	}
}

func (i *Interviewer) change(ctx context.Context, id string, step func(*session)) (*session, error) {
	i.mu.Lock()
	defer i.mu.Unlock()
	s, err := i.load(ctx, id)
	if err != nil {
		return nil, err
	}
	step(s)
	return s, i.save(ctx, id, s)
}

func (i *Interviewer) load(ctx context.Context, id string) (*session, error) {
	raw, err := i.sessions.Session(ctx, id)
	if err != nil {
		return nil, err
	}
	s := session{Open: map[string]string{}}
	return &s, json.Unmarshal(raw, &s)
}

func (i *Interviewer) save(ctx context.Context, id string, s *session) error {
	raw, err := json.Marshal(s)
	if err != nil {
		return err
	}
	return i.sessions.SaveSession(ctx, id, raw)
}
