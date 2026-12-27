package request

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"sync"
	"time"
)

const (
	quietFrom       = 22
	quietUntil      = 8
	settledAfter    = 5 * time.Second
	stillOpenFor    = 10 * time.Second
	announceWithin  = 48 * time.Hour
	requestPathFor  = "/requests/%d"
	metricsPath     = "/metrics"
	spendTag        = "spend"
	noticeTagFormat = "request-%d"
)

var (
	ErrDeviceGone = errors.New("the device no longer accepts notifications")
	ErrDevice     = errors.New("This device could not be registered for notifications.")
)

type Device struct {
	Endpoint string `json:"endpoint"`
	Key      string `json:"key"`
	Secret   string `json:"secret"`
}

type Recipient struct {
	UserID  int64
	Admin   bool
	Since   time.Time
	Choices map[NoticeKind]bool
}

type Push struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Path  string `json:"path"`
	Tag   string `json:"tag"`
	Count int    `json:"count"`
}

type Mailbox interface {
	Recipients(ctx context.Context) ([]Recipient, error)
	Claim(ctx context.Context, userID int64, notice Notice) (bool, error)
	Devices(ctx context.Context, userID int64) ([]Device, error)
	AddDevice(ctx context.Context, userID int64, device Device) error
	RemoveDevice(ctx context.Context, endpoint string) error
	Choices(ctx context.Context, userID int64) (map[NoticeKind]bool, error)
	Choose(ctx context.Context, userID int64, choice Choice) error
}

type Courier interface {
	PublicKey() string
	Accepts(device Device) bool
	Deliver(ctx context.Context, device Device, push Push) error
}

type sight struct {
	userID    int64
	requestID int64
}

type Announcer struct {
	store   Store
	mailbox Mailbox
	courier Courier
	limits  Limits
	now     func() time.Time
	zone    *time.Location
	mu      sync.Mutex
	seen    map[sight]time.Time
}

func NewAnnouncer(store Store, mailbox Mailbox, courier Courier, limits Limits, now func() time.Time, zone *time.Location) *Announcer {
	return &Announcer{store: store, mailbox: mailbox, courier: courier, limits: limits, now: now, zone: zone, seen: map[sight]time.Time{}}
}

func (a *Announcer) Run(ctx context.Context, every time.Duration) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for {
		if err := a.Tick(ctx); err != nil && ctx.Err() == nil {
			slog.Error("could not send the notifications", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (a *Announcer) Saw(viewer Viewer, requestID int64) {
	a.mu.Lock()
	defer a.mu.Unlock()
	now := a.now()
	a.seen[sight{viewer.ID, requestID}] = now
	for known, at := range a.seen {
		if now.Sub(at) > announceWithin {
			delete(a.seen, known)
		}
	}
}

func (a *Announcer) PublicKey() string {
	return a.courier.PublicKey()
}

func (a *Announcer) Register(ctx context.Context, viewer Viewer, device Device) error {
	if !a.courier.Accepts(device) {
		return ErrDevice
	}
	return a.mailbox.AddDevice(ctx, viewer.ID, device)
}

func (a *Announcer) Forget(ctx context.Context, endpoint string) error {
	return a.mailbox.RemoveDevice(ctx, endpoint)
}

func (a *Announcer) Choices(ctx context.Context, viewer Viewer) ([]Choice, error) {
	made, err := a.mailbox.Choices(ctx, viewer.ID)
	return choicesFor(viewer.Admin, made), err
}

func (a *Announcer) Choose(ctx context.Context, viewer Viewer, choice Choice) error {
	known := slices.ContainsFunc(choicesFor(viewer.Admin, nil), func(offered Choice) bool { return offered.Kind == choice.Kind })
	if !known {
		return ErrNotFound
	}
	return a.mailbox.Choose(ctx, viewer.ID, choice)
}

func (a *Announcer) Tick(ctx context.Context) error {
	if a.isQuiet() {
		return nil
	}
	recipients, err := a.mailbox.Recipients(ctx)
	if err != nil || len(recipients) == 0 {
		return err
	}
	moved, err := a.store.Moved(ctx, a.now().Add(-announceWithin))
	if err != nil {
		return err
	}
	load, err := a.store.Load(ctx, a.now())
	if err != nil {
		return err
	}
	var problems []error
	for _, recipient := range recipients {
		problems = append(problems, a.tell(ctx, recipient, moved, load))
	}
	return errors.Join(problems...)
}

func (a *Announcer) tell(ctx context.Context, to Recipient, moved []*Request, load Load) error {
	var notices []Notice
	waiting := 0
	for _, r := range moved {
		if r.OwnerID == to.UserID {
			if notice, found := r.ownerNotice(a.now()); found {
				notices = append(notices, notice)
			}
		}
		if to.Admin {
			notices = append(notices, r.adminNotices(to.UserID, a.now())...)
		}
		if r.waitsFor(to) {
			waiting++
		}
	}
	if to.Admin {
		notices = append(notices, spendNotices(load, a.limits, a.now())...)
	}
	choices := choicesFor(to.Admin, to.Choices)
	for _, notice := range notices {
		if !slices.Contains(choices, Choice{Kind: notice.Kind, On: true}) || a.now().Sub(notice.Moment) < settledAfter {
			continue
		}
		if !notice.isFor(to) {
			continue
		}
		isNew, err := a.mailbox.Claim(ctx, to.UserID, notice)
		if err != nil {
			return err
		}
		if !isNew || a.alreadyKnows(to.UserID, notice) {
			continue
		}
		if err := a.send(ctx, to.UserID, notice.push(waiting)); err != nil {
			return err
		}
	}
	return nil
}

func (a *Announcer) alreadyKnows(userID int64, notice Notice) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	at, looked := a.seen[sight{userID, notice.RequestID}]
	if notice.Reminder {
		return looked && a.now().Sub(at) < stillOpenFor
	}
	return looked && at.After(notice.Moment)
}

func (a *Announcer) send(ctx context.Context, userID int64, push Push) error {
	devices, err := a.mailbox.Devices(ctx, userID)
	if err != nil {
		return err
	}
	for _, device := range devices {
		err := a.courier.Deliver(ctx, device, push)
		if errors.Is(err, ErrDeviceGone) {
			err = a.mailbox.RemoveDevice(ctx, device.Endpoint)
		}
		if err != nil {
			slog.Warn("a notification was not delivered", "user", userID, "error", err)
		}
	}
	return nil
}

func (r *Request) waitsFor(to Recipient) bool {
	if r.OwnerID == to.UserID && (r.waitsForOwner() || r.Status == Stopped) {
		return true
	}
	return to.Admin && r.waitsForApproval()
}

func (n Notice) push(waiting int) Push {
	push := Push{Title: n.Title, Body: n.Body, Count: waiting, Path: metricsPath, Tag: spendTag}
	if n.RequestID != 0 {
		push.Path, push.Tag = fmt.Sprintf(requestPathFor, n.RequestID), fmt.Sprintf(noticeTagFormat, n.RequestID)
	}
	return push
}

func (a *Announcer) isQuiet() bool {
	hour := a.now().In(a.zone).Hour()
	return hour >= quietFrom || hour < quietUntil
}
