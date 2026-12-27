package request

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"
)

const (
	patchFile        = "change.patch"
	settleTime       = 20 * time.Second
	trackEvery       = time.Minute
	failuresToStop   = 20
	outputAttempts   = 4
	stoppedByFailure = "The build environment cannot be reached right now. Try again in a while."
	stoppedByBudget  = "The spending limit of this request is reached."
	stoppedByCrash   = "The work stopped unexpectedly."
)

type Engine struct {
	store      Store
	agents     Agents
	repository Repository
	rules      Rules
	siteURL    string
	now        func() time.Time
	outputWait time.Duration
	failures   map[int64]int
	tracked    map[int64]time.Time
}

func NewEngine(store Store, agents Agents, repository Repository, rules Rules, siteURL string, now func() time.Time, outputWait time.Duration) *Engine {
	return &Engine{
		store: store, agents: agents, repository: repository, rules: rules, siteURL: siteURL, now: now, outputWait: outputWait,
		failures: map[int64]int{}, tracked: map[int64]time.Time{},
	}
}

func (e *Engine) Run(ctx context.Context, every time.Duration) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for {
		e.Tick(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (e *Engine) Tick(ctx context.Context) {
	ids, err := e.store.Active(ctx)
	if err != nil {
		slog.Error("could not list the active requests", "error", err)
		return
	}
	for _, id := range ids {
		err := e.step(ctx, id)
		if ctx.Err() != nil {
			return
		}
		if err == nil {
			delete(e.failures, id)
			continue
		}
		e.failures[id]++
		slog.Error("a request could not advance", "request", id, "failures", e.failures[id], "error", err)
		if e.failures[id] >= failuresToStop {
			e.giveUp(ctx, id)
		}
	}
}

func (e *Engine) giveUp(ctx context.Context, id int64) {
	delete(e.failures, id)
	e.change(ctx, id, func(r *Request) Change {
		if r.Status == Review {
			return Change{}
		}
		return Change{Messages: r.Stop(stoppedByFailure, e.now())}
	})
}

func (e *Engine) step(ctx context.Context, id int64) error {
	r, err := e.store.Find(ctx, id)
	if err != nil {
		return err
	}
	if r.Status == Review {
		return e.follow(ctx, r)
	}
	if r.Session == "" {
		if r, err = e.start(ctx, r); err != nil {
			return err
		}
	}
	if r, err = e.deliver(ctx, r); err != nil {
		return err
	}
	return e.read(ctx, r)
}

func (e *Engine) start(ctx context.Context, r *Request) (*Request, error) {
	open := e.agents.StartChat
	var order Outgoing
	if r.Status == Building {
		open = e.agents.StartBuild
		messages, err := e.store.Messages(ctx, r.ID)
		if err != nil {
			return nil, err
		}
		order = Outgoing{Text: WorkOrder(r, messages), Attachments: attachmentsOf(messages)}
	}
	session, err := open(ctx, fmt.Sprintf("Request %d: %s", r.ID, r.Title))
	if err != nil {
		return nil, err
	}
	return e.store.Update(ctx, r.ID, func(r *Request) (Change, error) {
		r.Session = session
		r.Cursor = e.now()
		r.Seen = nil
		if order.Text != "" {
			r.Outbox = append(r.Outbox, order)
		}
		return Change{}, nil
	})
}

func (e *Engine) deliver(ctx context.Context, r *Request) (*Request, error) {
	for r.Session != "" && len(r.Outbox) > 0 {
		attachments, err := e.attachmentsFor(ctx, r.Outbox[0])
		if err != nil {
			return nil, err
		}
		err = e.agents.Send(ctx, r.Session, r.Outbox[0], attachments)
		if errors.Is(err, ErrAttachmentRefused) {
			err = e.agents.Send(ctx, r.Session, withoutAttachments(r.Outbox[0], attachments), nil)
		}
		if err != nil {
			return nil, err
		}
		next, err := e.store.Update(ctx, r.ID, func(r *Request) (Change, error) {
			if len(r.Outbox) > 0 {
				r.Outbox = r.Outbox[1:]
				r.SentAt = e.now()
				r.Working = true
			}
			return Change{}, nil
		})
		if err != nil {
			return nil, err
		}
		r = next
	}
	return r, nil
}

func (e *Engine) attachmentsFor(ctx context.Context, outgoing Outgoing) ([]Attachment, error) {
	var attachments []Attachment
	for _, id := range outgoing.Attachments {
		attachment, err := e.store.Attachment(ctx, id)
		if err != nil {
			return nil, err
		}
		attachments = append(attachments, attachment)
	}
	return newestThatFit(attachments), nil
}

func (e *Engine) read(ctx context.Context, r *Request) error {
	feed, err := e.agents.Read(ctx, r.Session, r.ReadFrom())
	if err != nil {
		return err
	}
	outcomes := map[string]prepared{}
	for _, entry := range feed.Entries {
		if _, known := r.Seen[entry.ID]; known || entry.Call == nil || entry.Call.Name != "submit_result" {
			continue
		}
		if outcomes[entry.ID], err = e.prepare(ctx, r.Session, entry.Call.Input); err != nil {
			return err
		}
	}
	session := r.Session
	_, err = e.store.Update(ctx, r.ID, func(r *Request) (Change, error) {
		if r.Session != session {
			return Change{}, nil
		}
		change := Change{Spent: r.Charge(feed.Cents)}
		for _, entry := range feed.Entries {
			if r.FirstSight(entry.ID, entry.At) {
				if step, taken := entry.step(); taken && r.Status == Building {
					change.Steps = append(change.Steps, step)
				}
				change.Messages = append(change.Messages, e.apply(r, entry, outcomes[entry.ID])...)
				change.Files = append(change.Files, outcomes[entry.ID].files...)
			}
		}
		change.Messages = append(change.Messages, e.settle(r, feed.State)...)
		return change, nil
	})
	return err
}

type prepared struct {
	outcome Outcome
	files   []File
	problem error
}

func (e *Engine) prepare(ctx context.Context, session string, input json.RawMessage) (prepared, error) {
	var outcome Outcome
	if err := json.Unmarshal(input, &outcome); err != nil {
		return prepared{problem: err}, nil
	}
	wanted := []string{patchFile}
	for _, shot := range outcome.Screenshots {
		wanted = append(wanted, shot.File)
		if shot.Before != "" {
			wanted = append(wanted, shot.Before)
		}
	}
	files, missing, err := e.outputs(ctx, session, wanted)
	if err != nil {
		return prepared{}, err
	}
	if len(missing) > 0 {
		return prepared{problem: errors.New("not found in /mnt/session/outputs: " + strings.Join(missing, ", "))}, nil
	}
	if err := e.rules.check(outcome); err != nil {
		return prepared{problem: err}, nil
	}
	patch, err := e.agents.Download(ctx, files[patchFile])
	if err != nil {
		return prepared{}, err
	}
	var problem *PatchError
	if err := e.repository.Check(ctx, patch); errors.As(err, &problem) {
		return prepared{problem: problem}, nil
	} else if err != nil {
		return prepared{}, err
	}
	outcome.PatchFileID = files[patchFile]
	kept := []File{{ID: outcome.PatchFileID, Content: patch}}
	for i := range outcome.Screenshots {
		shot := &outcome.Screenshots[i]
		shot.FileID, shot.BeforeFileID = files[shot.File], files[shot.Before]
		for _, id := range []string{shot.FileID, shot.BeforeFileID} {
			if id == "" {
				continue
			}
			picture, err := e.agents.Download(ctx, id)
			if err != nil {
				return prepared{}, err
			}
			kept = append(kept, File{ID: id, Content: picture})
		}
	}
	return prepared{outcome: outcome, files: kept}, nil
}

func (e *Engine) outputs(ctx context.Context, session string, wanted []string) (map[string]string, []string, error) {
	var files map[string]string
	var missing []string
	for attempt := range outputAttempts {
		if attempt > 0 {
			time.Sleep(e.outputWait)
		}
		var err error
		if files, err = e.agents.Outputs(ctx, session); err != nil {
			return nil, nil, err
		}
		missing = nil
		for _, name := range wanted {
			if files[name] == "" {
				missing = append(missing, name)
			}
		}
		if len(missing) == 0 {
			break
		}
	}
	return files, missing, nil
}

func (e *Engine) apply(r *Request, entry Entry, submitted prepared) []Message {
	if entry.Call == nil {
		if r.Status != Asking && r.Status != Summary || strings.TrimSpace(entry.Text) == "" {
			return nil
		}
		return []Message{AgentSaid(entry.Text, entry.At)}
	}
	messages, err := e.answer(r, entry, submitted)
	if err != nil {
		r.Refuse(entry.ID, err)
	}
	return messages
}

func (e *Engine) answer(r *Request, entry Entry, submitted prepared) ([]Message, error) {
	input := entry.Call.Input
	switch entry.Call.Name {
	case "ask_question":
		var question Question
		if err := json.Unmarshal(input, &question); err != nil {
			return nil, err
		}
		return r.Ask(entry.ID, question, entry.At)
	case "suggest_closing":
		var body struct{ Reason string }
		if err := json.Unmarshal(input, &body); err != nil {
			return nil, err
		}
		return r.SuggestClosing(entry.ID, body.Reason, entry.At)
	case "propose_summary":
		var brief Brief
		if err := json.Unmarshal(input, &brief); err != nil {
			return nil, err
		}
		return r.ProposeBrief(entry.ID, brief, entry.At)
	case "report_progress":
		var body struct{ Text string }
		if err := json.Unmarshal(input, &body); err != nil {
			return nil, err
		}
		return r.Progress(entry.ID, body.Text, entry.At)
	case "report_blocked":
		var body struct{ Reason string }
		if err := json.Unmarshal(input, &body); err != nil {
			return nil, err
		}
		if strings.TrimSpace(body.Reason) == "" {
			return nil, errors.New("reason is empty")
		}
		return r.Stop(body.Reason, entry.At), nil
	case "submit_result":
		if submitted.problem != nil {
			return nil, submitted.problem
		}
		return r.Deliver(entry.ID, submitted.outcome, entry.At)
	}
	return nil, errors.New("unknown tool " + entry.Call.Name)
}

func (e *Engine) settle(r *Request, state SessionState) []Message {
	if r.Status == Stopped || r.Status == Closed {
		return nil
	}
	if r.Status == Summary || r.Status == Result {
		r.Working = false
		return nil
	}
	justSent := e.now().Sub(r.SentAt) < settleTime
	switch state {
	case SessionBroken:
		return r.Stop(stoppedByCrash, e.now())
	case SessionOutOfCash:
		return r.Stop(stoppedByBudget, e.now())
	case SessionEnded:
		r.Working = len(r.Outbox) > 0 || justSent
		if r.Status == Building && !r.Working {
			return r.Remind(e.now())
		}
	default:
		r.Working = r.PendingCall == ""
	}
	return nil
}

func (e *Engine) follow(ctx context.Context, r *Request) error {
	if r.PRNumber == 0 {
		err := e.publish(ctx, r)
		if err == nil || ctx.Err() != nil {
			return err
		}
		return errors.Join(err, e.change(ctx, r.ID, func(r *Request) Change {
			r.PublishFailed(err)
			return Change{}
		}))
	}
	if e.now().Sub(e.tracked[r.ID]) < trackEvery {
		return nil
	}
	state, err := e.repository.Track(ctx, r.PRNumber)
	if err != nil {
		return err
	}
	e.tracked[r.ID] = e.now()
	return e.change(ctx, r.ID, func(r *Request) Change {
		switch state {
		case PullLive:
			return Change{Messages: r.Released(e.now())}
		case PullReverted:
			return Change{Messages: r.TakenBack(e.now())}
		case PullDeclined:
			return Change{Messages: r.Declined(e.now())}
		}
		return Change{}
	})
}

func (e *Engine) publish(ctx context.Context, r *Request) error {
	patch, err := keptFile(ctx, e.store, e.agents, r.ID, r.Outcome.PatchFileID)
	if errors.Is(err, ErrFileGone) {
		return e.change(ctx, r.ID, func(r *Request) Change {
			return Change{Messages: r.HandOverAgain(e.now())}
		})
	}
	if err != nil {
		return err
	}
	pull, err := e.repository.Propose(ctx, NewProposal(r, patch, e.rules, e.siteURL))
	var problem *PatchError
	if errors.As(err, &problem) {
		return e.change(ctx, r.ID, func(r *Request) Change {
			return Change{Messages: r.Rework(problem.Problem, e.now())}
		})
	}
	if err != nil {
		return err
	}
	return e.change(ctx, r.ID, func(r *Request) Change {
		r.Published(pull.Number, pull.URL)
		return Change{}
	})
}

func (e *Engine) change(ctx context.Context, id int64, step func(*Request) Change) error {
	_, err := e.store.Update(ctx, id, func(r *Request) (Change, error) { return step(r), nil })
	return err
}
