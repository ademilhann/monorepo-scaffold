package request

import (
	"context"
	"errors"
	"log/slog"
	"time"
)

type Viewer struct {
	ID    int64
	Admin bool
}

func (v Viewer) maySee(r *Request) bool {
	return v.Admin || r.OwnerID == v.ID
}

type Service struct {
	store  Store
	agents Agents
	limits Limits
	now    func() time.Time
}

func NewService(store Store, agents Agents, limits Limits, now func() time.Time) *Service {
	return &Service{store: store, agents: agents, limits: limits, now: now}
}

type Opening struct {
	Said
	FollowsID int64 `json:"followsId"`
}

func (s *Service) Open(ctx context.Context, viewer Viewer, opening Opening) (*Request, error) {
	load, err := s.store.Load(ctx, s.now())
	if err != nil {
		return nil, err
	}
	if err := s.limits.AllowNew(load); err != nil {
		return nil, err
	}
	var previous *Request
	if opening.FollowsID != 0 {
		if previous, err = s.find(ctx, viewer, opening.FollowsID); err != nil {
			return nil, err
		}
	}
	r, messages, err := Open(viewer.ID, opening.Said, previous, s.now())
	if err != nil {
		return nil, err
	}
	return r, s.store.Create(ctx, r, Change{Messages: messages, Attachments: opening.attachments()})
}

func (s *Service) find(ctx context.Context, viewer Viewer, id int64) (*Request, error) {
	r, err := s.store.Find(ctx, id)
	if err != nil {
		return nil, err
	}
	if !viewer.maySee(r) {
		return nil, ErrNotFound
	}
	return r, nil
}

func (s *Service) List(ctx context.Context, viewer Viewer) ([]*Request, error) {
	if viewer.Admin {
		return s.store.List(ctx, 0)
	}
	return s.store.List(ctx, viewer.ID)
}

func (s *Service) View(ctx context.Context, viewer Viewer, id int64) (*Request, []Message, error) {
	r, err := s.find(ctx, viewer, id)
	if err != nil {
		return nil, nil, err
	}
	messages, err := s.store.Messages(ctx, id)
	return r, messages, err
}

func (s *Service) Steps(ctx context.Context, viewer Viewer, id int64) ([]Step, error) {
	if _, err := s.find(ctx, viewer, id); err != nil {
		return nil, err
	}
	steps, err := s.store.Steps(ctx, id)
	if err != nil || viewer.Admin {
		return steps, err
	}
	return withoutDetails(steps), nil
}

func (s *Service) UsualBuild(ctx context.Context) (int64, error) {
	times, err := s.store.BuildTimes(ctx)
	if err != nil || len(times) < enoughBuilds {
		return 0, err
	}
	return median(times), nil
}

func (s *Service) News(ctx context.Context) ([]News, error) {
	released, err := s.store.Released(ctx)
	if err != nil {
		return nil, err
	}
	news := make([]News, len(released))
	for i, r := range released {
		news[i] = newsOf(r)
	}
	return news, nil
}

func (s *Service) Metrics(ctx context.Context, viewer Viewer) (Metrics, error) {
	if !viewer.Admin {
		return Metrics{}, ErrNotFound
	}
	requests, err := s.store.List(ctx, 0)
	if err != nil {
		return Metrics{}, err
	}
	load, err := s.store.Load(ctx, s.now())
	if err != nil {
		return Metrics{}, err
	}
	thisMonth := monthOf(s.now())
	spending, err := s.store.Spending(ctx, thisMonth.AddDate(0, 1-trendMonths, 0))
	metrics := Measure(requests, load, s.limits)
	metrics.Months = trendOf(requests, spending, thisMonth)
	metrics.People = peopleOf(requests, spending, thisMonth)
	return metrics, err
}

func (s *Service) Say(ctx context.Context, viewer Viewer, id int64, said Said) error {
	return s.change(ctx, viewer, id, func(r *Request) (Change, error) {
		messages, err := r.Say(said, s.now())
		return Change{Messages: messages, Attachments: said.attachments()}, err
	})
}

func (s *Service) Judge(ctx context.Context, viewer Viewer, id int64, verdict Verdict) error {
	return s.act(ctx, viewer, id, func(r *Request) ([]Message, error) {
		if r.OwnerID != viewer.ID {
			return nil, ErrNotNow
		}
		return r.Judge(verdict, s.now())
	})
}

func (s *Service) AddAttachment(ctx context.Context, name string, content []byte) (string, error) {
	attachment, err := NewAttachment(name, content)
	if err != nil {
		return "", err
	}
	return attachment.ID, s.store.AddAttachment(ctx, attachment)
}

func (s *Service) Attachment(ctx context.Context, viewer Viewer, id int64, attachmentID string) (Attachment, error) {
	if _, err := s.find(ctx, viewer, id); err != nil {
		return Attachment{}, err
	}
	attachment, err := s.store.Attachment(ctx, attachmentID)
	if err == nil && attachment.RequestID != id {
		return Attachment{}, ErrAttachmentMissing
	}
	return attachment, err
}

func (s *Service) Approve(ctx context.Context, viewer Viewer, id int64) error {
	load, err := s.store.Load(ctx, s.now())
	if err != nil {
		return err
	}
	return s.act(ctx, viewer, id, func(r *Request) ([]Message, error) { return r.Approve(load, s.limits, s.now()) })
}

func (s *Service) Retry(ctx context.Context, viewer Viewer, id int64) error {
	load, err := s.store.Load(ctx, s.now())
	if err != nil {
		return err
	}
	return s.act(ctx, viewer, id, func(r *Request) ([]Message, error) { return r.Retry(load, s.limits, s.now()) })
}

func (s *Service) Accept(ctx context.Context, viewer Viewer, id int64) error {
	return s.act(ctx, viewer, id, func(r *Request) ([]Message, error) { return r.Accept(s.now()) })
}

func (s *Service) Cancel(ctx context.Context, viewer Viewer, id int64) error {
	session := ""
	err := s.act(ctx, viewer, id, func(r *Request) ([]Message, error) {
		session = r.Session
		return r.Cancel(s.now())
	})
	if err != nil || session == "" {
		return err
	}
	if err := s.agents.Interrupt(ctx, session); err != nil {
		slog.Warn("could not interrupt a cancelled session", "request", id, "error", err)
	}
	return nil
}

func (s *Service) Screenshot(ctx context.Context, viewer Viewer, id int64, fileID string) ([]byte, error) {
	r, err := s.find(ctx, viewer, id)
	if err != nil {
		return nil, err
	}
	if r.Outcome == nil || !r.Outcome.shows(fileID) {
		return nil, ErrNotFound
	}
	return keptFile(ctx, s.store, s.agents, id, fileID)
}

func keptFile(ctx context.Context, store Store, agents Agents, id int64, fileID string) ([]byte, error) {
	content, err := store.File(ctx, id, fileID)
	if errors.Is(err, ErrFileGone) {
		return agents.Download(ctx, fileID)
	}
	return content, err
}

func (s *Service) act(ctx context.Context, viewer Viewer, id int64, step func(*Request) ([]Message, error)) error {
	return s.change(ctx, viewer, id, func(r *Request) (Change, error) {
		messages, err := step(r)
		return Change{Messages: messages}, err
	})
}

func (s *Service) change(ctx context.Context, viewer Viewer, id int64, step func(*Request) (Change, error)) error {
	_, err := s.store.Update(ctx, id, func(r *Request) (Change, error) {
		if !viewer.maySee(r) {
			return Change{}, ErrNotFound
		}
		return step(r)
	})
	return err
}

func (o Outcome) shows(fileID string) bool {
	for _, shot := range o.Screenshots {
		if fileID != "" && (shot.FileID == fileID || shot.BeforeFileID == fileID) {
			return true
		}
	}
	return false
}
