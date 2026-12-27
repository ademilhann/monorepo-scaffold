package account

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
)

type memoryStore struct {
	users   []User
	signIns map[string]int64
	expiry  map[string]time.Time
	invites map[string]string
	saves   int
}

func (m *memoryStore) SaveAdmin(_ context.Context, login, name, password string) error {
	m.saves++
	for i := range m.users {
		if m.users[i].Login == login {
			m.users[i].Password = password
			return nil
		}
	}
	m.users = append(m.users, User{ID: int64(len(m.users) + 1), Login: login, Name: name, Admin: true, Password: password})
	return nil
}

func (m *memoryStore) UserByLogin(_ context.Context, login string) (User, error) {
	for _, user := range m.users {
		if user.Login == login {
			return user, nil
		}
	}
	return User{}, ErrNotFound
}

func (m *memoryStore) UserBySignIn(_ context.Context, tokenHash string, now time.Time) (User, error) {
	id, found := m.signIns[tokenHash]
	if !found || !m.expiry[tokenHash].After(now) {
		return User{}, ErrNotFound
	}
	return m.users[id-1], nil
}

func (m *memoryStore) Users(context.Context) ([]User, error) { return m.users, nil }

func (m *memoryStore) SetDisabled(_ context.Context, id int64, disabled bool) error {
	m.users[id-1].Disabled = disabled
	return nil
}

func (m *memoryStore) AddSignIn(_ context.Context, userID int64, tokenHash string, expires time.Time) error {
	m.signIns[tokenHash] = userID
	m.expiry[tokenHash] = expires
	return nil
}

func (m *memoryStore) RemoveSignIn(_ context.Context, tokenHash string) error {
	delete(m.signIns, tokenHash)
	return nil
}

func (m *memoryStore) AddInvite(_ context.Context, tokenHash, name string, expires time.Time) error {
	m.invites[tokenHash] = name
	m.expiry[tokenHash] = expires
	return nil
}

func (m *memoryStore) InviteName(_ context.Context, tokenHash string, now time.Time) (string, error) {
	if name, found := m.invites[tokenHash]; found && m.expiry[tokenHash].After(now) {
		return name, nil
	}
	return "", ErrInviteInvalid
}

func (m *memoryStore) UseInvite(ctx context.Context, tokenHash, login, password string, now time.Time) (int64, error) {
	name, err := m.InviteName(ctx, tokenHash, now)
	if err != nil {
		return 0, err
	}
	delete(m.invites, tokenHash)
	m.users = append(m.users, User{ID: int64(len(m.users) + 1), Login: login, Name: name, Password: password})
	return int64(len(m.users)), nil
}

const adminPassword = "correct horse battery"

type desk struct {
	*Service
	store *memoryStore
	clock time.Time
	admin User
}

func newDesk(t *testing.T) *desk {
	t.Helper()
	d := &desk{store: &memoryStore{signIns: map[string]int64{}, expiry: map[string]time.Time{}, invites: map[string]string{}}, clock: time.Date(2026, 12, 26, 9, 0, 0, 0, time.UTC)}
	d.Service = NewService(d.store, func() time.Time { return d.clock })
	if err := d.EnsureAdmin(context.Background(), "admin", "Admin", adminPassword); err != nil {
		t.Fatal(err)
	}
	d.admin = d.store.users[0]
	return d
}

func TestTheAdminSignsInAndOut(t *testing.T) {
	d := newDesk(t)
	token, err := d.SignIn(context.Background(), " Admin ", adminPassword, "1.1.1.1")
	if err != nil {
		t.Fatal(err)
	}
	if user, err := d.Who(context.Background(), token); err != nil || !user.Admin {
		t.Fatalf("got %+v %v", user, err)
	}
	if err := d.SignOut(context.Background(), token); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Who(context.Background(), token); !errors.Is(err, ErrSignedOut) {
		t.Fatalf("got %v", err)
	}
}

func TestTheAdminPasswordIsWrittenOnlyWhenItChanges(t *testing.T) {
	d := newDesk(t)
	_ = d.EnsureAdmin(context.Background(), "admin", "Admin", adminPassword)
	if d.store.saves != 1 {
		t.Fatalf("saved %d times", d.store.saves)
	}
	_ = d.EnsureAdmin(context.Background(), "admin", "Admin", "another long password")
	if d.store.saves != 2 {
		t.Fatal("the new password was not saved")
	}
}

func TestNoSecretIsStoredAsItIs(t *testing.T) {
	d := newDesk(t)
	token, _ := d.SignIn(context.Background(), "admin", adminPassword, "1.1.1.1")
	if _, stored := d.store.signIns[token]; stored || strings.Contains(d.store.users[0].Password, adminPassword) {
		t.Fatal("a secret is stored in clear text")
	}
}

func TestFiveWrongPasswordsLockTheAddressForFifteenMinutes(t *testing.T) {
	d := newDesk(t)
	for range triesPerAddress {
		if _, err := d.SignIn(context.Background(), "admin", "wrong password", "1.1.1.1"); !errors.Is(err, ErrWrongPassword) {
			t.Fatalf("got %v", err)
		}
	}
	if _, err := d.SignIn(context.Background(), "admin", adminPassword, "1.1.1.1"); !errors.Is(err, ErrTooManyTries) {
		t.Fatalf("got %v", err)
	}
	if _, err := d.SignIn(context.Background(), "admin", adminPassword, "2.2.2.2"); err != nil {
		t.Fatalf("another address is locked too: %v", err)
	}
	d.clock = d.clock.Add(triesWindow)
	if _, err := d.SignIn(context.Background(), "admin", adminPassword, "1.1.1.1"); err != nil {
		t.Fatalf("still locked: %v", err)
	}
}

func TestAnUnknownUserLooksLikeAWrongPassword(t *testing.T) {
	if _, err := newDesk(t).SignIn(context.Background(), "nobody", adminPassword, "1.1.1.1"); !errors.Is(err, ErrWrongPassword) {
		t.Fatalf("got %v", err)
	}
}

func TestASignInExpires(t *testing.T) {
	d := newDesk(t)
	token, _ := d.SignIn(context.Background(), "admin", adminPassword, "1.1.1.1")
	d.clock = d.clock.Add(signInLife)
	if _, err := d.Who(context.Background(), token); !errors.Is(err, ErrSignedOut) {
		t.Fatalf("got %v", err)
	}
}

func TestAnInviteWorksOnce(t *testing.T) {
	d := newDesk(t)
	invite, err := d.Invite(context.Background(), d.admin, "Grace  Miller")
	if err != nil {
		t.Fatal(err)
	}
	token, err := d.AcceptInvite(context.Background(), invite, "grace", "a long password")
	if err != nil {
		t.Fatal(err)
	}
	if user, _ := d.Who(context.Background(), token); user.Name != "Grace Miller" || user.Admin {
		t.Fatalf("got %+v", user)
	}
	if _, err := d.AcceptInvite(context.Background(), invite, "grace2", "a long password"); !errors.Is(err, ErrInviteInvalid) {
		t.Fatalf("got %v", err)
	}
}

func TestAnInviteExpiresAfterAWeek(t *testing.T) {
	d := newDesk(t)
	invite, _ := d.Invite(context.Background(), d.admin, "Grace")
	d.clock = d.clock.Add(inviteLife)
	if _, err := d.InvitedName(context.Background(), invite); !errors.Is(err, ErrInviteInvalid) {
		t.Fatalf("got %v", err)
	}
}

func TestAnInviteAsksForAProperLoginAndPassword(t *testing.T) {
	d := newDesk(t)
	invite, _ := d.Invite(context.Background(), d.admin, "Grace")
	if _, err := d.AcceptInvite(context.Background(), invite, "gra ce", "a long password"); !errors.Is(err, ErrBadLogin) {
		t.Fatalf("got %v", err)
	}
	if _, err := d.AcceptInvite(context.Background(), invite, "grace", "short"); !errors.Is(err, ErrWeakPassword) {
		t.Fatalf("got %v", err)
	}
}

func TestOnlyTheAdminManagesUsersAndNeverLocksOutHimself(t *testing.T) {
	d := newDesk(t)
	member := User{ID: 2}
	_, invited := d.Invite(context.Background(), member, "Biri")
	_, listed := d.Users(context.Background(), member)
	for _, err := range []error{invited, listed, d.SetDisabled(context.Background(), member, 1, true), d.SetDisabled(context.Background(), d.admin, d.admin.ID, true)} {
		if !errors.Is(err, ErrNotAllowed) {
			t.Fatalf("got %v", err)
		}
	}
}

func TestADisabledUserIsOut(t *testing.T) {
	d := newDesk(t)
	invite, _ := d.Invite(context.Background(), d.admin, "Grace")
	token, _ := d.AcceptInvite(context.Background(), invite, "grace", "a long password")
	if err := d.SetDisabled(context.Background(), d.admin, 2, true); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Who(context.Background(), token); !errors.Is(err, ErrSignedOut) {
		t.Fatalf("got %v", err)
	}
	if _, err := d.SignIn(context.Background(), "grace", "a long password", "1.1.1.1"); !errors.Is(err, ErrWrongPassword) {
		t.Fatalf("got %v", err)
	}
}
