package request

import (
	"errors"
	"strings"
	"time"
)

type Status string

const (
	Asking   Status = "asking"
	Summary  Status = "summary"
	Building Status = "building"
	Result   Status = "result"
	Review   Status = "review"
	Live     Status = "live"
	Reverted Status = "reverted"
	Stopped  Status = "stopped"
	Closed   Status = "closed"
)

var Active = []Status{Asking, Summary, Building, Result, Review}

const (
	titleLength  = 80
	maxReminders = 2
	readOverlap  = 30 * time.Second
	seenWindow   = 2 * time.Minute
)

var (
	ErrEmptyText     = errors.New("Please write something first.")
	ErrTextTooLong   = errors.New("The message is too long. Please shorten it.")
	ErrNotNow        = errors.New("The request is not ready for this step. Reload the page.")
	ErrReviewFull    = errors.New("Three requests are in the final check right now. You can approve once one of them is done.")
	ErrMonthSpent    = errors.New("The spending limit of this month is reached. You can go on next month.")
	ErrQuestionWaits = errors.New("the previous question has no answer yet, ask one question at a time")
	ErrFileGone      = errors.New("the file no longer exists")
	ErrSessionGone   = errors.New("the session no longer exists")
	ErrNotFound      = errors.New("Request not found.")
	ErrNotEnded      = errors.New("This request is still open. You can write what you want to add inside it.")
)

type Outgoing struct {
	CallID      string   `json:"callId,omitempty"`
	Text        string   `json:"text"`
	Attachments []string `json:"pictures,omitempty"`
	IsError     bool     `json:"isError,omitempty"`
}

type Verdict string

const (
	Worked Verdict = "worked"
	Failed Verdict = "failed"
)

type Request struct {
	ID          int64
	OwnerID     int64
	OwnerName   string
	Title       string
	Status      Status
	Session     string
	PendingCall string
	Working     bool
	Outbox      []Outgoing
	Seen        map[string]time.Time
	Cursor      time.Time
	Brief       *Brief
	Outcome     *Outcome
	PRNumber    int
	PRURL       string
	StopReason  string
	SessionCost int64
	CostCents   int64
	ChatCents   int64
	Questions   int
	Rounds      int
	Reminders   int
	SentAt      time.Time
	CreatedAt   time.Time
	ApprovedAt  *time.Time
	AcceptedAt  *time.Time
	FinishedAt  *time.Time
	MovedAt     *time.Time
	SpentIn     map[Status]int64
	EndedIn     Status
	FollowsID   int64
	Verdict     Verdict
}

type Load struct {
	InReview   int
	MonthCents int64
}

type Limits struct {
	ChatCents  int64
	BuildCents int64
	MonthCents int64
	InReview   int
}

func DefaultLimits() Limits {
	return Limits{ChatCents: 300, BuildCents: 2000, MonthCents: 18000, InReview: 3}
}

func Open(ownerID int64, said Said, previous *Request, now time.Time) (*Request, []Message, error) {
	said, err := said.clean()
	if err != nil {
		return nil, nil, err
	}
	r := &Request{OwnerID: ownerID, Title: shorten(said.Text, titleLength), Status: Asking, CreatedAt: now, Cursor: now, MovedAt: &now}
	message := userSaid(said, now)
	if previous != nil {
		if !previous.isOver() {
			return nil, nil, ErrNotEnded
		}
		r.FollowsID = previous.ID
		said.Text = continuation(previous, said.Text)
	}
	r.send(said)
	return r, []Message{message}, nil
}

func (r *Request) isOver() bool {
	return r.Status == Live || r.Status == Reverted || r.Status == Closed
}

func (r *Request) Say(said Said, now time.Time) ([]Message, error) {
	said, err := said.clean()
	if err != nil {
		return nil, err
	}
	switch r.Status {
	case Asking:
	case Summary:
		r.move(Asking, now)
	case Result:
		r.move(Building, now)
		r.Rounds++
		r.Reminders = 0
	default:
		return nil, ErrNotNow
	}
	r.send(said)
	return []Message{userSaid(said, now)}, nil
}

func (r *Request) Ask(callID string, question Question, now time.Time) ([]Message, error) {
	if r.Status != Asking {
		return nil, ErrNotNow
	}
	if r.PendingCall != "" {
		return nil, ErrQuestionWaits
	}
	if err := question.check(); err != nil {
		return nil, err
	}
	r.PendingCall = callID
	r.Questions++
	r.move(Asking, now)
	return []Message{agentShowed(KindQuestion, question.Text, question, now)}, nil
}

func (r *Request) SuggestClosing(callID, reason string, now time.Time) ([]Message, error) {
	if r.Status != Asking {
		return nil, ErrNotNow
	}
	if r.PendingCall != "" {
		return nil, ErrQuestionWaits
	}
	if strings.TrimSpace(reason) == "" {
		return nil, errors.New("reason is empty")
	}
	r.PendingCall = callID
	r.move(Asking, now)
	return []Message{agentShowed(KindClosing, reason, nil, now)}, nil
}

func (r *Request) ProposeBrief(callID string, brief Brief, now time.Time) ([]Message, error) {
	if r.Status != Asking {
		return nil, ErrNotNow
	}
	if r.PendingCall != "" {
		return nil, ErrQuestionWaits
	}
	if err := brief.check(); err != nil {
		return nil, err
	}
	r.Brief = &brief
	r.Title = shorten(brief.Title, titleLength)
	r.move(Summary, now)
	r.reply(callID, "The summary is on the user's screen. End your turn. If the user wants a change, it arrives as the next message.")
	return []Message{agentShowed(KindBrief, brief.Title, brief, now)}, nil
}

func (r *Request) Approve(load Load, limits Limits, now time.Time) ([]Message, error) {
	if r.Status != Summary {
		return nil, ErrNotNow
	}
	if err := limits.allow(load); err != nil {
		return nil, err
	}
	r.ChatCents = r.CostCents
	r.ApprovedAt = &now
	r.startBuilding(now)
	return []Message{noted("The summary is approved and the build has started.", now)}, nil
}

func (r *Request) Retry(load Load, limits Limits, now time.Time) ([]Message, error) {
	if r.Status != Stopped || r.ApprovedAt == nil {
		return nil, ErrNotNow
	}
	if err := limits.allow(load); err != nil {
		return nil, err
	}
	r.startBuilding(now)
	r.FinishedAt = nil
	return []Message{noted("The build has started again.", now)}, nil
}

func (r *Request) Progress(callID, text string, now time.Time) ([]Message, error) {
	if r.Status != Building {
		return nil, ErrNotNow
	}
	if strings.TrimSpace(text) == "" {
		return nil, errors.New("text is empty")
	}
	r.reply(callID, "Shown.")
	return []Message{agentShowed(KindProgress, text, nil, now)}, nil
}

func (r *Request) Deliver(callID string, outcome Outcome, now time.Time) ([]Message, error) {
	if r.Status != Building {
		return nil, ErrNotNow
	}
	if err := outcome.check(); err != nil {
		return nil, err
	}
	r.Outcome = &outcome
	r.move(Result, now)
	r.reply(callID, "The result is on the user's screen. End your turn. If the user wants a change, it arrives as the next message: apply it, update the output files and call submit_result again.")
	return []Message{agentShowed(KindOutcome, r.Title, outcome, now)}, nil
}

func (r *Request) Accept(now time.Time) ([]Message, error) {
	if r.Status != Result {
		return nil, ErrNotNow
	}
	r.move(Review, now)
	r.AcceptedAt = &now
	return []Message{noted("The result is approved and goes to the final check.", now)}, nil
}

func (r *Request) Published(number int, url string) {
	r.PRNumber = number
	r.PRURL = url
	r.StopReason = ""
}

func (r *Request) PublishFailed(problem error) {
	if r.Status == Review && r.PRNumber == 0 {
		r.StopReason = problem.Error()
	}
}

func (r *Request) Rework(problem string, now time.Time) []Message {
	r.reopen("The user accepted the result, but the patch could not be published: "+problem+
		"\nBring your work onto the newest main (git pull), solve the problem, run the affected tests again, update the output files and call submit_result again.", now)
	return []Message{noted("Another change went live in the meantime. The result is being updated to match and will come back for your approval.", now)}
}

func (r *Request) HandOverAgain(now time.Time) []Message {
	r.reopen("The user accepted the result, but the output files were lost before they could be published. Do not change the work."+
		"\nWrite change.patch and every screenshot to /mnt/session/outputs again and call submit_result again.", now)
	return []Message{noted("The finished files could not be reached. They are being prepared again and the result will come back for your approval.", now)}
}

func (r *Request) reopen(order string, now time.Time) {
	r.move(Building, now)
	r.AcceptedAt = nil
	r.StopReason = ""
	r.Reminders = 0
	r.send(Said{Text: order})
}

func (r *Request) Released(now time.Time) []Message {
	r.finish(Live, now)
	return []Message{noted("The change is live.", now)}
}

func (r *Request) TakenBack(now time.Time) []Message {
	r.finish(Reverted, now)
	return []Message{noted("Something went wrong during the release and the change was taken back. The approver can see it.", now)}
}

func (r *Request) Declined(now time.Time) []Message {
	r.finish(Closed, now)
	return []Message{noted("The change was not accepted in the final check.", now)}
}

func (r *Request) Judge(verdict Verdict, now time.Time) ([]Message, error) {
	if r.Status != Live || r.Verdict != "" {
		return nil, ErrNotNow
	}
	switch verdict {
	case Worked:
		r.Verdict = verdict
		return []Message{noted("The requester says it helped.", now)}, nil
	case Failed:
		r.Verdict = verdict
		return []Message{noted("The requester says it is not what they expected.", now)}, nil
	}
	return nil, ErrNotNow
}

func (r *Request) Cancel(now time.Time) ([]Message, error) {
	switch r.Status {
	case Asking, Summary, Building, Result, Stopped:
	default:
		return nil, ErrNotNow
	}
	r.finish(Closed, now)
	return []Message{noted("The request is closed.", now)}, nil
}

func (r *Request) Stop(reason string, now time.Time) []Message {
	r.finish(Stopped, now)
	r.StopReason = reason
	return []Message{noted(reason, now)}
}

func (r *Request) Remind(now time.Time) []Message {
	if r.Reminders >= maxReminders {
		return r.Stop("The build could not be finished. You can try again.", now)
	}
	r.Reminders++
	r.send(Said{Text: "You ended your turn without calling submit_result or report_blocked. Finish the work and call one of them."})
	return nil
}

func (r *Request) Refuse(callID string, problem error) {
	r.Outbox = append(r.Outbox, Outgoing{CallID: callID, Text: problem.Error(), IsError: true})
}

func (r *Request) Charge(sessionCents int64) int64 {
	spent := sessionCents - r.SessionCost
	if spent <= 0 {
		return 0
	}
	r.SessionCost = sessionCents
	r.CostCents += spent
	return spent
}

func (r *Request) ReadFrom() time.Time {
	return r.Cursor.Add(-readOverlap)
}

func (r *Request) FirstSight(eventID string, at time.Time) bool {
	if _, known := r.Seen[eventID]; known || at.Before(r.Cursor.Add(-seenWindow)) {
		return false
	}
	if r.Seen == nil {
		r.Seen = map[string]time.Time{}
	}
	r.Seen[eventID] = at
	if at.After(r.Cursor) {
		r.Cursor = at
	}
	for id, seenAt := range r.Seen {
		if seenAt.Before(r.Cursor.Add(-seenWindow)) {
			delete(r.Seen, id)
		}
	}
	return true
}

func (r *Request) move(status Status, now time.Time) {
	if r.MovedAt != nil {
		if r.SpentIn == nil {
			r.SpentIn = map[Status]int64{}
		}
		r.SpentIn[r.Status] += max(0, int64(now.Sub(*r.MovedAt).Seconds()))
	}
	r.Status = status
	r.MovedAt = &now
}

func (r *Request) startBuilding(now time.Time) {
	r.move(Building, now)
	r.EndedIn = ""
	r.Session = ""
	r.SessionCost = 0
	r.PendingCall = ""
	r.Outbox = nil
	r.Reminders = 0
	r.StopReason = ""
}

func (r *Request) finish(status Status, now time.Time) {
	if r.Status != Stopped {
		r.EndedIn = r.Status
	}
	r.move(status, now)
	r.Working = false
	r.PendingCall = ""
	r.Outbox = nil
	r.FinishedAt = &now
}

func (r *Request) send(said Said) {
	r.Outbox = append(r.Outbox, Outgoing{CallID: r.PendingCall, Text: said.Text, Attachments: said.attachments()})
	r.PendingCall = ""
}

func (r *Request) reply(callID, text string) {
	r.Outbox = append(r.Outbox, Outgoing{CallID: callID, Text: text})
}

func (l Limits) allow(load Load) error {
	if load.MonthCents >= l.MonthCents {
		return ErrMonthSpent
	}
	if load.InReview >= l.InReview {
		return ErrReviewFull
	}
	return nil
}

func (l Limits) AllowNew(load Load) error {
	if load.MonthCents >= l.MonthCents {
		return ErrMonthSpent
	}
	return nil
}

func shorten(text string, limit int) string {
	runes := []rune(strings.Join(strings.Fields(text), " "))
	if len(runes) <= limit {
		return string(runes)
	}
	return string(runes[:limit-1]) + "…"
}
