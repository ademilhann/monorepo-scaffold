package request

import (
	"slices"
	"time"
)

type NoticeKind string

const (
	NoticeQuestion NoticeKind = "question"
	NoticeSummary  NoticeKind = "summary"
	NoticeResult   NoticeKind = "result"
	NoticeLive     NoticeKind = "live"
	NoticeStopped  NoticeKind = "stopped"
	NoticeReturned NoticeKind = "returned"
	NoticeWaiting  NoticeKind = "waiting"
	NoticeApproval NoticeKind = "approval"
	NoticeTrouble  NoticeKind = "trouble"
	NoticeSpend    NoticeKind = "spend"
	NoticeOpened   NoticeKind = "opened"
)

const (
	remindAfter  = 24 * time.Hour
	spendWarning = 80
	fullPercent  = 100
)

var (
	ownerNotices = []NoticeKind{NoticeQuestion, NoticeSummary, NoticeResult, NoticeLive, NoticeStopped, NoticeReturned, NoticeWaiting}
	adminNotices = []NoticeKind{NoticeApproval, NoticeTrouble, NoticeSpend, NoticeOpened}
	quietAtFirst = []NoticeKind{NoticeOpened}
)

type Notice struct {
	Kind      NoticeKind
	RequestID int64
	Moment    time.Time
	Title     string
	Body      string
	Reminder  bool
}

type Choice struct {
	Kind NoticeKind `json:"kind"`
	On   bool       `json:"on"`
}

func choicesFor(admin bool, made map[NoticeKind]bool) []Choice {
	kinds := ownerNotices
	if admin {
		kinds = slices.Concat(ownerNotices, adminNotices)
	}
	choices := make([]Choice, len(kinds))
	for i, kind := range kinds {
		on, known := made[kind]
		choices[i] = Choice{Kind: kind, On: on || !known && !slices.Contains(quietAtFirst, kind)}
	}
	return choices
}

func (r *Request) notice(kind NoticeKind, body string) Notice {
	return Notice{Kind: kind, RequestID: r.ID, Moment: *r.MovedAt, Title: r.Title, Body: body}
}

func (r *Request) isForgotten(now time.Time) bool {
	return now.Sub(*r.MovedAt) >= remindAfter
}

func (r *Request) reminder(kind NoticeKind, body string) Notice {
	again := r.notice(kind, body)
	again.Reminder = true
	return again
}

func (n Notice) dueAt() time.Time {
	if n.Reminder {
		return n.Moment.Add(remindAfter)
	}
	return n.Moment
}

func (n Notice) isFor(to Recipient) bool {
	return n.RequestID == 0 || n.dueAt().After(to.Since)
}

func (r *Request) waitsForOwner() bool {
	return r.Status == Asking && r.PendingCall != "" || r.Status == Summary || r.Status == Result
}

func (r *Request) wasDeclined() bool {
	return r.Status == Closed && r.EndedIn == Review
}

func (r *Request) ownerNotice(now time.Time) (Notice, bool) {
	switch {
	case r.MovedAt == nil:
		return Notice{}, false
	case r.waitsForOwner() && r.isForgotten(now):
		return r.reminder(NoticeWaiting, "Your request has been waiting for your answer since yesterday."), true
	case r.Status == Asking && r.PendingCall != "":
		return r.notice(NoticeQuestion, "We have a question for you."), true
	case r.Status == Summary:
		return r.notice(NoticeSummary, "The summary is ready. We start building when you approve it."), true
	case r.Status == Result:
		return r.notice(NoticeResult, "Your change is built. Have a look at the screenshots."), true
	case r.Status == Live:
		return r.notice(NoticeLive, "Your change is live."), true
	case r.Status == Stopped:
		return r.notice(NoticeStopped, "Something went wrong. You can try again."), true
	case r.Status == Reverted || r.wasDeclined():
		return r.notice(NoticeReturned, "The change did not go live. See why."), true
	}
	return Notice{}, false
}

func (r *Request) adminNotices(adminID int64, now time.Time) []Notice {
	if r.MovedAt == nil {
		return nil
	}
	var notices []Notice
	if r.OwnerID != adminID && now.Sub(r.CreatedAt) < remindAfter {
		opened := r.notice(NoticeOpened, r.OwnerName+" opened a new request.")
		opened.Moment = r.CreatedAt
		notices = append(notices, opened)
	}
	switch {
	case r.waitsForApproval() && r.isForgotten(now):
		notices = append(notices, r.reminder(NoticeApproval, "The pull request has been waiting for your approval since yesterday."))
	case r.waitsForApproval():
		notices = append(notices, r.notice(NoticeApproval, "A new pull request waits for your approval."))
	case r.OwnerID != adminID && (r.Status == Stopped || r.Status == Reverted):
		notices = append(notices, r.notice(NoticeTrouble, "The request stopped. The reason is inside."))
	}
	return notices
}

func (r *Request) waitsForApproval() bool {
	return r.Status == Review && r.PRNumber > 0
}

func spendNotices(load Load, limits Limits, now time.Time) []Notice {
	month := monthOf(now)
	switch percent := fullPercent * load.MonthCents / max(1, limits.MonthCents); {
	case percent >= fullPercent:
		return []Notice{{Kind: NoticeSpend, Moment: month, Title: "Monthly limit reached", Body: "No new work starts until next month.", Reminder: true}}
	case percent >= spendWarning:
		return []Notice{{Kind: NoticeSpend, Moment: month, Title: "Close to the monthly limit", Body: "80% of this month's spending limit is used."}}
	}
	return nil
}
