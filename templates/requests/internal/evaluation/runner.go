package evaluation

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"ms-requests/internal/request"
)

type People interface {
	Answer(ctx context.Context, c ChatCase, dialogue string) (string, error)
	JudgeChat(ctx context.Context, c ChatCase, dialogue string) (ChatOpinion, error)
	JudgeBuild(ctx context.Context, c BuildCase, outcome request.Outcome, patch string) (BuildOpinion, error)
}

type Runner struct {
	Store     request.Store
	Service   *request.Service
	People    People
	Viewer    request.Viewer
	Limits    request.Limits
	LookEvery time.Duration
	Patience  time.Duration
	KeepPatch func(name string, patch []byte) error
}

func (r Runner) Run(ctx context.Context, cases Cases, atOnce int) []Verdict {
	verdicts := make([]Verdict, len(cases.Chat)+len(cases.Build))
	places := make(chan struct{}, atOnce)
	var all sync.WaitGroup
	start := func(position int, name string, work func(ctx context.Context) (Verdict, error)) {
		all.Go(func() {
			places <- struct{}{}
			defer func() { <-places }()
			limited, stop := context.WithTimeout(ctx, r.Patience)
			defer stop()
			began := time.Now()
			verdict, err := work(limited)
			if err != nil {
				verdict.Problems = append(verdict.Problems, err.Error())
			}
			verdict.Case, verdict.Took = name, time.Since(began)
			verdicts[position] = verdict
		})
	}
	for i, c := range cases.Chat {
		start(i, c.Name, func(ctx context.Context) (Verdict, error) { return r.chat(ctx, c) })
	}
	for i, c := range cases.Build {
		start(len(cases.Chat)+i, c.Name, func(ctx context.Context) (Verdict, error) { return r.build(ctx, c) })
	}
	all.Wait()
	return verdicts
}

func (r Runner) chat(ctx context.Context, c ChatCase) (Verdict, error) {
	opened, err := r.Service.Open(ctx, r.Viewer, request.Opening{Said: request.Said{Text: c.Opening}})
	if err != nil {
		return Verdict{}, err
	}
	for {
		current, messages, err := r.wait(ctx, opened.ID, isChatTurnOver)
		if err != nil {
			return Verdict{}, err
		}
		dialogue := write(messages)
		verdict := Verdict{Questions: current.Questions, Cents: current.CostCents, Dialogue: dialogue}
		ending, over := endingOf(current, messages)
		if over {
			opinion, err := r.People.JudgeChat(ctx, c, dialogue)
			if err != nil {
				return verdict, err
			}
			verdict.Problems = chatProblems(c, ending, current.Questions, messages, opinion)
			verdict.Remarks = opinion.Remarks
			return verdict, r.Service.Cancel(ctx, r.Viewer, opened.ID)
		}
		if current.Status == request.Stopped {
			return verdict, errors.New("stopped: " + current.StopReason)
		}
		answer, err := r.People.Answer(ctx, c, dialogue)
		if err != nil {
			return verdict, err
		}
		if err := r.Service.Say(ctx, r.Viewer, opened.ID, request.Said{Text: answer}); err != nil {
			return verdict, err
		}
	}
}

func (r Runner) build(ctx context.Context, c BuildCase) (Verdict, error) {
	now := time.Now()
	work, _, err := request.Open(r.Viewer.ID, request.Said{Text: c.Brief.Goal}, nil, now)
	if err != nil {
		return Verdict{}, err
	}
	if _, err := work.ProposeBrief("evaluation", c.Brief, now); err != nil {
		return Verdict{}, err
	}
	if _, err := work.Approve(request.Load{}, r.Limits, now); err != nil {
		return Verdict{}, err
	}
	if err := r.Store.Create(ctx, work, request.Change{}); err != nil {
		return Verdict{}, err
	}
	current, messages, err := r.wait(ctx, work.ID, func(current *request.Request, _ []request.Message) bool {
		return current.Status != request.Building
	})
	if err != nil {
		return Verdict{}, err
	}
	verdict := Verdict{Cents: current.CostCents, Dialogue: write(messages)}
	if current.Status != request.Result {
		return verdict, errors.New("stopped: " + current.StopReason)
	}
	patch, err := r.Store.File(ctx, work.ID, current.Outcome.PatchFileID)
	if err != nil {
		return verdict, err
	}
	if err := r.KeepPatch(c.Name, patch); err != nil {
		return verdict, err
	}
	opinion, err := r.People.JudgeBuild(ctx, c, *current.Outcome, string(patch))
	if err != nil {
		return verdict, err
	}
	for _, line := range opinion.Unmet {
		verdict.Problems = append(verdict.Problems, "not met: "+line)
	}
	verdict.Remarks = opinion.Remarks
	return verdict, r.Service.Cancel(ctx, r.Viewer, work.ID)
}

func (r Runner) wait(ctx context.Context, id int64, over func(*request.Request, []request.Message) bool) (*request.Request, []request.Message, error) {
	look := time.NewTicker(r.LookEvery)
	defer look.Stop()
	for {
		current, messages, err := r.Service.View(ctx, r.Viewer, id)
		if err != nil {
			return nil, nil, err
		}
		if over(current, messages) {
			return current, messages, nil
		}
		select {
		case <-ctx.Done():
			return nil, nil, fmt.Errorf("no result in time: %w", ctx.Err())
		case <-look.C:
		}
	}
}

func isChatTurnOver(current *request.Request, messages []request.Message) bool {
	if current.Status != request.Asking {
		return true
	}
	return !current.Working && len(current.Outbox) == 0 && messages[len(messages)-1].Author != request.User
}

func endingOf(current *request.Request, messages []request.Message) (Ending, bool) {
	if current.Status == request.Summary {
		return EndsWithSummary, true
	}
	if current.PendingCall != "" && messages[len(messages)-1].Kind == request.KindClosing {
		return EndsWithClosing, true
	}
	return "", false
}

func write(messages []request.Message) string {
	var text strings.Builder
	for _, message := range messages {
		fmt.Fprintf(&text, "[%s, %s] %s\n", message.Author, message.Kind, message.Text)
		if len(message.Payload) > 0 {
			text.WriteString(readable(message.Payload))
		}
	}
	return text.String()
}

func readable(payload json.RawMessage) string {
	var value any
	if json.Unmarshal(payload, &value) != nil {
		return ""
	}
	pretty, err := json.MarshalIndent(value, "  ", " ")
	if err != nil {
		return ""
	}
	return "  " + string(pretty) + "\n"
}
