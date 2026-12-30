package store

import (
	"context"
	"errors"
	"reflect"
	"sync"
	"testing"
	"time"

	"sf-requests/internal/account"
	"sf-requests/internal/dbtest"
	"sf-requests/internal/request"
)

var noon = time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC)

func openStore(t *testing.T) *Store {
	t.Helper()
	return openAt(t, dbtest.FreshDatabase(t))
}

func openAt(t *testing.T, address string) *Store {
	t.Helper()
	s, err := Open(t.Context(), address)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func addUser(t *testing.T, s *Store, login string) int64 {
	t.Helper()
	if err := (Accounts{s}).SaveAdmin(context.Background(), login, "Grace", "hash"); err != nil {
		t.Fatal(err)
	}
	user, err := (Accounts{s}).UserByLogin(context.Background(), login)
	if err != nil {
		t.Fatal(err)
	}
	return user.ID
}

func addRequest(t *testing.T, s *Store, ownerID int64) *request.Request {
	t.Helper()
	r, messages, err := request.Open(ownerID, request.Said{Text: "I want a filter"}, nil, noon)
	if err != nil {
		t.Fatal(err)
	}
	if err := (Requests{s}).Create(context.Background(), r, request.Change{Messages: messages}); err != nil {
		t.Fatal(err)
	}
	return r
}

func TestARequestComesBackAsItWasSaved(t *testing.T) {
	s := openStore(t)
	r := addRequest(t, s, addUser(t, s, "grace"))
	saved, err := Requests{s}.Update(context.Background(), r.ID, func(r *request.Request) (request.Change, error) {
		r.Outbox = nil
		r.FirstSight("evt-1", noon.Add(time.Second))
		r.Working = true
		r.Session = "sesn_1"
		r.SentAt = noon
		messages, err := r.ProposeBrief("call", request.Brief{Title: "Filter", Goal: "Speed", Changes: []string{"a"}, Acceptance: []string{"b"}}, noon)
		return request.Change{Messages: messages, Spent: r.Charge(12)}, err
	})
	if err != nil {
		t.Fatal(err)
	}
	found, err := Requests{s}.Find(context.Background(), r.ID)
	if err != nil {
		t.Fatal(err)
	}
	found.Cursor, saved.Cursor = found.Cursor.UTC(), saved.Cursor.UTC()
	found.CreatedAt, saved.CreatedAt = found.CreatedAt.UTC(), saved.CreatedAt.UTC()
	found.SentAt, saved.SentAt = found.SentAt.UTC(), saved.SentAt.UTC()
	foundMoved, savedMoved := found.MovedAt.UTC(), saved.MovedAt.UTC()
	found.MovedAt, saved.MovedAt = &foundMoved, &savedMoved
	if !reflect.DeepEqual(found, saved) {
		t.Fatalf("\nfound %+v\nsaved %+v", found, saved)
	}
	messages, err := Requests{s}.Messages(context.Background(), r.ID)
	if err != nil || len(messages) != 2 || messages[1].Kind != request.KindBrief || len(messages[1].Payload) == 0 {
		t.Fatalf("messages %+v %v", messages, err)
	}
	load, err := Requests{s}.Load(context.Background(), time.Now())
	if err != nil || load.MonthCents != 12 || load.InReview != 0 {
		t.Fatalf("load %+v %v", load, err)
	}
}

func TestARefusedChangeLeavesNothingBehind(t *testing.T) {
	s := openStore(t)
	r := addRequest(t, s, addUser(t, s, "grace"))
	refused := errors.New("no")
	_, err := Requests{s}.Update(context.Background(), r.ID, func(r *request.Request) (request.Change, error) {
		r.Title = "changed"
		return request.Change{Spent: 5}, refused
	})
	if !errors.Is(err, refused) {
		t.Fatalf("got %v", err)
	}
	if found, _ := (Requests{s}).Find(context.Background(), r.ID); found.Title == "changed" {
		t.Fatal("the change was saved")
	}
}

func TestTwoClicksAtTheSameMomentCountOnce(t *testing.T) {
	s := openStore(t)
	r := addRequest(t, s, addUser(t, s, "grace"))
	var wait sync.WaitGroup
	outcomes := make(chan error, 2)
	for range 2 {
		wait.Go(func() {
			_, err := Requests{s}.Update(context.Background(), r.ID, func(r *request.Request) (request.Change, error) {
				messages, err := r.Cancel(noon)
				return request.Change{Messages: messages}, err
			})
			outcomes <- err
		})
	}
	wait.Wait()
	first, second := <-outcomes, <-outcomes
	if (first == nil) == (second == nil) {
		t.Fatalf("got %v and %v", first, second)
	}
}

func TestListsKeepOwnersApart(t *testing.T) {
	s := openStore(t)
	first, second := addUser(t, s, "grace"), addUser(t, s, "henry")
	addRequest(t, s, first)
	addRequest(t, s, second)
	own, _ := Requests{s}.List(context.Background(), first)
	all, _ := Requests{s}.List(context.Background(), 0)
	active, _ := Requests{s}.Active(context.Background())
	if len(own) != 1 || own[0].OwnerID != first || len(all) != 2 || len(active) != 2 {
		t.Fatalf("own %d, all %d, active %d", len(own), len(all), len(active))
	}
}

func TestAnInviteIsUsedOnceAndATakenLoginLeavesItOpen(t *testing.T) {
	s := openStore(t)
	accounts := Accounts{s}
	ctx := context.Background()
	addUser(t, s, "grace")
	if err := accounts.AddInvite(ctx, "hash", "Henry", noon.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if _, err := accounts.UseInvite(ctx, "hash", "grace", "p", noon); !errors.Is(err, account.ErrLoginTaken) {
		t.Fatalf("got %v", err)
	}
	if _, err := accounts.UseInvite(ctx, "hash", "henry", "p", noon); err != nil {
		t.Fatal(err)
	}
	if _, err := accounts.UseInvite(ctx, "hash", "henry2", "p", noon); !errors.Is(err, account.ErrInviteInvalid) {
		t.Fatalf("got %v", err)
	}
}

func TestDisablingAUserEndsTheirSignIns(t *testing.T) {
	s := openStore(t)
	accounts := Accounts{s}
	ctx := context.Background()
	id := addUser(t, s, "grace")
	if err := accounts.AddSignIn(ctx, id, "token", time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if _, err := accounts.UserBySignIn(ctx, "token", time.Now()); err != nil {
		t.Fatal(err)
	}
	if err := accounts.SetDisabled(ctx, id, true); err != nil {
		t.Fatal(err)
	}
	if _, err := accounts.UserBySignIn(ctx, "token", time.Now()); !errors.Is(err, account.ErrNotFound) {
		t.Fatalf("got %v", err)
	}
}

func TestTheAgentSetupIsRemembered(t *testing.T) {
	s := openStore(t)
	ctx := context.Background()
	if id, _, err := s.AgentSetup(ctx, "chat"); id != "" || err != nil {
		t.Fatalf("got %q %v", id, err)
	}
	_ = s.SaveAgentSetup(ctx, "chat", "agent_1", "a")
	_ = s.SaveAgentSetup(ctx, "chat", "agent_1", "b")
	if id, fingerprint, _ := s.AgentSetup(ctx, "chat"); id != "agent_1" || fingerprint != "b" {
		t.Fatalf("got %q %q", id, fingerprint)
	}
}

func TestOpeningTwiceKeepsTheData(t *testing.T) {
	address := dbtest.FreshDatabase(t)
	addUser(t, openAt(t, address), "grace")
	again := openAt(t, address)
	if users, _ := (Accounts{again}).Users(context.Background()); len(users) != 1 {
		t.Fatalf("got %d users", len(users))
	}
}

func TestCreateKeepsAnAlreadyApprovedSummary(t *testing.T) {
	s := openStore(t)
	approved := noon.Add(time.Hour)
	r := &request.Request{
		OwnerID: addUser(t, s, "grace"), Title: "Filter", Status: request.Building, Cursor: noon, CreatedAt: noon,
		Brief: &request.Brief{Goal: "Show the products that run low"}, ApprovedAt: &approved,
	}
	if err := (Requests{s}).Create(t.Context(), r, request.Change{}); err != nil {
		t.Fatal(err)
	}
	found, err := (Requests{s}).Find(t.Context(), r.ID)
	if err != nil {
		t.Fatal(err)
	}
	if found.Brief == nil || found.Brief.Goal != r.Brief.Goal || found.ApprovedAt == nil || !found.ApprovedAt.Equal(approved) {
		t.Fatalf("%+v", found)
	}
}

func TestPicturesReleasesAndSpendingAreFound(t *testing.T) {
	s := openStore(t)
	requests := Requests{s}
	r := addRequest(t, s, addUser(t, s, "grace"))
	if err := requests.AddAttachment(t.Context(), request.Attachment{ID: "p1", Name: "screen.png", Type: "image/png", Content: []byte("x")}); err != nil {
		t.Fatal(err)
	}
	_, err := requests.Update(t.Context(), r.ID, func(r *request.Request) (request.Change, error) {
		r.Released(noon.Add(time.Hour))
		r.AcceptedAt = &noon
		r.SpentIn[request.Building] = 900
		return request.Change{Attachments: []string{"p1"}, Spent: 25}, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if picture, err := requests.Attachment(t.Context(), "p1"); err != nil || picture.RequestID != r.ID || picture.Name != "screen.png" || string(picture.Content) != "x" {
		t.Errorf("picture %+v %v", picture, err)
	}
	if released, err := requests.Released(t.Context()); err != nil || len(released) != 1 {
		t.Errorf("released %d %v", len(released), err)
	}
	if moved, err := requests.Moved(t.Context(), noon); err != nil || len(moved) != 1 {
		t.Errorf("moved %d %v", len(moved), err)
	}
	if moved, _ := requests.Moved(t.Context(), noon.Add(2*time.Hour)); len(moved) != 0 {
		t.Errorf("an old end is still news: %d", len(moved))
	}
	if times, err := requests.BuildTimes(t.Context()); err != nil || !reflect.DeepEqual(times, []int64{900}) {
		t.Errorf("build times %v %v", times, err)
	}
	if spending, err := requests.Spending(t.Context(), noon.AddDate(-1, 0, 0)); err != nil || len(spending) != 1 || spending[0].Cents != 25 || spending[0].Owner != "Grace" {
		t.Errorf("spending %+v %v", spending, err)
	}
}

func TestTheFilesOfAResultAreKeptPerRequest(t *testing.T) {
	s := openStore(t)
	owner := addUser(t, s, "grace")
	first, second := addRequest(t, s, owner), addRequest(t, s, owner)
	keep := func(content string) {
		t.Helper()
		if _, err := (Requests{s}).Update(t.Context(), first.ID, func(*request.Request) (request.Change, error) {
			return request.Change{Files: []request.File{{ID: "patch", Content: []byte(content)}}}, nil
		}); err != nil {
			t.Fatal(err)
		}
	}
	keep("old")
	keep("new\x00")
	if content, err := (Requests{s}).File(t.Context(), first.ID, "patch"); err != nil || string(content) != "new\x00" {
		t.Errorf("got %q %v", content, err)
	}
	if _, err := (Requests{s}).File(t.Context(), second.ID, "patch"); !errors.Is(err, request.ErrFileGone) {
		t.Errorf("another request reads the file: %v", err)
	}
}

func TestSpendingIsAddedUpPerMonthAndPerson(t *testing.T) {
	december, january := monthOf(noon), monthOf(noon.AddDate(0, 1, 0))
	sums := perMonthAndOwner([]request.Spending{
		{Month: january, OwnerID: 1, Cents: 4}, {Month: december, OwnerID: 2, Cents: 3},
		{Month: december, OwnerID: 1, Cents: 1}, {Month: december, OwnerID: 1, Cents: 2},
	})
	want := []request.Spending{{Month: december, OwnerID: 1, Cents: 3}, {Month: december, OwnerID: 2, Cents: 3}, {Month: january, OwnerID: 1, Cents: 4}}
	if !reflect.DeepEqual(sums, want) {
		t.Errorf("got %+v", sums)
	}
}

func TestASessionIsKeptUntilItChanges(t *testing.T) {
	s := openStore(t)
	if _, err := s.Session(t.Context(), "one"); !errors.Is(err, request.ErrSessionGone) {
		t.Errorf("got %v", err)
	}
	for _, state := range []string{`{"a":1}`, `{"b": "ü"}`} {
		if err := s.SaveSession(t.Context(), "one", []byte(state)); err != nil {
			t.Fatal(err)
		}
		if found, err := s.Session(t.Context(), "one"); err != nil || string(found) != state {
			t.Errorf("got %s, %v", found, err)
		}
	}
}
