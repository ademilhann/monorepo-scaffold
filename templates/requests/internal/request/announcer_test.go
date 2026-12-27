package request

import (
	"context"
	"errors"
	"testing"
	"time"
)

type memoryMailbox struct {
	recipients []Recipient
	claimed    map[Notice]bool
	removed    []string
}

func (m *memoryMailbox) Recipients(context.Context) ([]Recipient, error) { return m.recipients, nil }

func (m *memoryMailbox) Claim(_ context.Context, userID int64, notice Notice) (bool, error) {
	key := Notice{Kind: notice.Kind, RequestID: notice.RequestID, Moment: notice.Moment.UTC(), Reminder: notice.Reminder, Title: string(rune(userID))}
	isNew := !m.claimed[key]
	m.claimed[key] = true
	return isNew, nil
}

func (m *memoryMailbox) Devices(context.Context, int64) ([]Device, error) {
	return []Device{{Endpoint: "https://push.test/1"}}, nil
}

func (m *memoryMailbox) AddDevice(context.Context, int64, Device) error { return nil }

func (m *memoryMailbox) RemoveDevice(_ context.Context, endpoint string) error {
	m.removed = append(m.removed, endpoint)
	return nil
}

func (m *memoryMailbox) Choices(context.Context, int64) (map[NoticeKind]bool, error) { return nil, nil }

func (m *memoryMailbox) Choose(context.Context, int64, Choice) error { return nil }

type fakeCourier struct {
	pushes  []Push
	problem error
}

func (f *fakeCourier) PublicKey() string { return "key" }

func (f *fakeCourier) Accepts(Device) bool { return true }

func (f *fakeCourier) Deliver(_ context.Context, _ Device, push Push) error {
	f.pushes = append(f.pushes, push)
	return f.problem
}

type square struct {
	*stage
	mailbox   *memoryMailbox
	courier   *fakeCourier
	announcer *Announcer
}

func newSquare(t *testing.T, to Recipient) *square {
	s := &square{stage: newStage(t), courier: &fakeCourier{}, mailbox: &memoryMailbox{recipients: []Recipient{to}, claimed: map[Notice]bool{}}}
	s.announcer = NewAnnouncer(s.store, s.mailbox, s.courier, DefaultLimits(), func() time.Time { return s.clock }, time.FixedZone("", 3*60*60))
	return s
}

func (s *square) after(wait time.Duration) []string {
	s.t.Helper()
	s.clock = s.clock.Add(wait)
	s.courier.pushes = nil
	s.must(s.announcer.Tick(context.Background()))
	var bodies []string
	for _, push := range s.courier.pushes {
		bodies = append(bodies, push.Body)
	}
	return bodies
}

func (s *square) expect(got []string, want ...string) {
	s.t.Helper()
	if len(got) != len(want) {
		s.t.Fatalf("sent %q, want %q", got, want)
	}
	for i := range want {
		if got[i] != want[i] {
			s.t.Fatalf("sent %q, want %q", got, want)
		}
	}
}

const (
	summaryBody  = "The summary is ready. We start building when you approve it."
	forgotten    = "Your request has been waiting for your answer since yesterday."
	approvalBody = "A new pull request waits for your approval."
	reminderBody = "The pull request has been waiting for your approval since yesterday."
)

func (s *square) toSummary() int64 {
	id := s.open()
	s.tick()
	s.agentCalls("evt-summary", "propose_summary", validBrief())
	return id
}

func TestTheOwnerHearsOnceAndIsRemindedOnceADayLater(t *testing.T) {
	s := newSquare(t, Recipient{UserID: 7})
	s.toSummary()
	s.expect(s.after(0))
	s.expect(s.after(time.Minute), summaryBody)
	if push := s.courier.pushes[0]; push.Path != "/requests/1" || push.Tag != "request-1" || push.Title != "Customer filter" || push.Count != 1 {
		t.Errorf("push %+v", push)
	}
	s.expect(s.after(time.Minute))
	s.expect(s.after(24*time.Hour), forgotten)
	s.expect(s.after(time.Hour))
}

func TestNothingIsSentAtNightAndTheNewestStateIsToldInTheMorning(t *testing.T) {
	s := newSquare(t, Recipient{UserID: 7})
	s.clock = time.Date(2026, 12, 26, 20, 0, 0, 0, time.UTC)
	s.toSummary()
	s.expect(s.after(time.Minute))
	s.expect(s.after(8 * time.Hour))
	s.expect(s.after(time.Hour), summaryBody)
}

func TestAPersonWhoHasTheRequestOpenIsNotDisturbed(t *testing.T) {
	s := newSquare(t, Recipient{UserID: 7})
	id := s.toSummary()
	s.clock = s.clock.Add(2 * time.Second)
	s.announcer.Saw(s.owner, id)
	s.expect(s.after(time.Minute))
}

func TestAKindThatIsSwitchedOffStaysSilent(t *testing.T) {
	s := newSquare(t, Recipient{UserID: 7, Choices: map[NoticeKind]bool{NoticeSummary: false}})
	s.toSummary()
	s.expect(s.after(time.Minute))
}

func TestADeviceIsNotToldWhatHappenedBeforeItWasAdded(t *testing.T) {
	s := newSquare(t, Recipient{UserID: 7, Since: noon.Add(time.Hour)})
	s.toSummary()
	s.expect(s.after(2 * time.Hour))
}

func TestTheAdminHearsAboutApprovalAndMoneyButNotAboutNewRequests(t *testing.T) {
	s := newSquare(t, Recipient{UserID: 1, Admin: true})
	id := s.toResult()
	s.expect(s.after(time.Minute))
	s.must(s.service.Accept(context.Background(), s.owner, id))
	s.tick()
	s.expect(s.after(time.Minute), approvalBody)
	s.store.spent = 15000
	s.expect(s.after(time.Minute), "80% of this month's spending limit is used.")
	s.store.spent = 18000
	s.expect(s.after(time.Minute), "No new work starts until next month.")
	s.expect(s.after(24*time.Hour), reminderBody)
}

func TestTheAdminMayAskToHearAboutNewRequests(t *testing.T) {
	s := newSquare(t, Recipient{UserID: 1, Admin: true, Choices: map[NoticeKind]bool{NoticeOpened: true}})
	s.open()
	s.expect(s.after(time.Minute), " opened a new request.")
}

func TestADeviceThatIsGoneIsForgotten(t *testing.T) {
	s := newSquare(t, Recipient{UserID: 7})
	s.courier.problem = ErrDeviceGone
	s.toSummary()
	s.after(time.Minute)
	if len(s.mailbox.removed) != 1 {
		t.Errorf("removed %v", s.mailbox.removed)
	}
}

func TestOnlyADeclinedRequestIsReturnedNotOneTheOwnerClosed(t *testing.T) {
	declined := accepted(t)
	declined.Declined(noon)
	if notice, found := declined.ownerNotice(noon); !found || notice.Kind != NoticeReturned {
		t.Errorf("declined: %+v %v", notice, found)
	}
	closed := finished(t)
	if _, err := closed.Cancel(noon); err != nil {
		t.Fatal(err)
	}
	if notice, found := closed.ownerNotice(noon); found {
		t.Errorf("closed by the owner: %+v", notice)
	}
}

func TestAUserMayNotChooseTheKindsOfTheAdmin(t *testing.T) {
	s := newSquare(t, Recipient{})
	if err := s.announcer.Choose(context.Background(), s.owner, Choice{Kind: NoticeSpend}); !errors.Is(err, ErrNotFound) {
		t.Errorf("got %v", err)
	}
}
