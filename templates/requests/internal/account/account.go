package account

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"regexp"
	"strings"
	"time"
)

const (
	inviteLife        = 7 * 24 * time.Hour
	signInLife        = 30 * 24 * time.Hour
	minPasswordLength = 10
	maxPasswordLength = 200
	maxNameLength     = 60
	tokenBytes        = 32
)

var (
	ErrWrongPassword = errors.New("The user name or the password is wrong.")
	ErrTooManyTries  = errors.New("Too many failed attempts. Try again in 15 minutes.")
	ErrSignedOut     = errors.New("You are signed out. Please sign in again.")
	ErrInviteInvalid = errors.New("This invitation was used or has expired. Ask for a new one.")
	ErrWeakPassword  = errors.New("The password needs at least 10 characters.")
	ErrBadLogin      = errors.New("A user name has 3 to 30 characters: lower case letters, digits, dots and dashes.")
	ErrLoginTaken    = errors.New("This user name is taken. Choose another one.")
	ErrBadName       = errors.New("The name cannot be empty or longer than 60 characters.")
	ErrNotAllowed    = errors.New("You are not allowed to do this.")
	ErrNotFound      = errors.New("User not found.")

	loginShape = regexp.MustCompile(`^[a-z0-9][a-z0-9.-]{2,29}$`)
)

type User struct {
	ID        int64     `json:"id"`
	Login     string    `json:"login"`
	Name      string    `json:"name"`
	Admin     bool      `json:"admin"`
	Disabled  bool      `json:"disabled"`
	CreatedAt time.Time `json:"createdAt"`
	Password  string    `json:"-"`
}

type Store interface {
	SaveAdmin(ctx context.Context, login, name, password string) error
	UserByLogin(ctx context.Context, login string) (User, error)
	UserBySignIn(ctx context.Context, tokenHash string, now time.Time) (User, error)
	Users(ctx context.Context) ([]User, error)
	SetDisabled(ctx context.Context, id int64, disabled bool) error
	AddSignIn(ctx context.Context, userID int64, tokenHash string, expires time.Time) error
	RemoveSignIn(ctx context.Context, tokenHash string) error
	AddInvite(ctx context.Context, tokenHash, name string, expires time.Time) error
	InviteName(ctx context.Context, tokenHash string, now time.Time) (string, error)
	UseInvite(ctx context.Context, tokenHash, login, password string, now time.Time) (int64, error)
}

type Service struct {
	store    Store
	attempts *attempts
	now      func() time.Time
}

func NewService(store Store, now func() time.Time) *Service {
	return &Service{store: store, attempts: newAttempts(), now: now}
}

func (s *Service) EnsureAdmin(ctx context.Context, login, name, password string) error {
	if err := checkPassword(password); err != nil {
		return err
	}
	saved, err := s.store.UserByLogin(ctx, login)
	if err == nil && saved.Admin && passwordMatches(saved.Password, password) {
		return nil
	}
	if err != nil && !errors.Is(err, ErrNotFound) {
		return err
	}
	return s.store.SaveAdmin(ctx, login, name, hashPassword(password))
}

func (s *Service) SignIn(ctx context.Context, login, password, address string) (string, error) {
	login = strings.ToLower(strings.TrimSpace(login))
	if !s.attempts.allowed(login, address, s.now()) {
		return "", ErrTooManyTries
	}
	user, err := s.store.UserByLogin(ctx, login)
	if err != nil && !errors.Is(err, ErrNotFound) {
		return "", err
	}
	known := err == nil && !user.Disabled
	if !known {
		user.Password = unknownUserPassword
	}
	if len(password) > maxPasswordLength || !passwordMatches(user.Password, password) || !known {
		s.attempts.failed(login, address, s.now())
		return "", ErrWrongPassword
	}
	s.attempts.succeeded(login, address)
	return s.startSignIn(ctx, user.ID)
}

func (s *Service) Who(ctx context.Context, token string) (User, error) {
	if token == "" {
		return User{}, ErrSignedOut
	}
	user, err := s.store.UserBySignIn(ctx, hashToken(token), s.now())
	if errors.Is(err, ErrNotFound) || err == nil && user.Disabled {
		return User{}, ErrSignedOut
	}
	return user, err
}

func (s *Service) SignOut(ctx context.Context, token string) error {
	return s.store.RemoveSignIn(ctx, hashToken(token))
}

func (s *Service) Invite(ctx context.Context, by User, name string) (string, error) {
	if !by.Admin {
		return "", ErrNotAllowed
	}
	name = strings.Join(strings.Fields(name), " ")
	if name == "" || len([]rune(name)) > maxNameLength {
		return "", ErrBadName
	}
	token := newToken()
	return token, s.store.AddInvite(ctx, hashToken(token), name, s.now().Add(inviteLife))
}

func (s *Service) InvitedName(ctx context.Context, token string) (string, error) {
	return s.store.InviteName(ctx, hashToken(token), s.now())
}

func (s *Service) AcceptInvite(ctx context.Context, token, login, password string) (string, error) {
	login = strings.ToLower(strings.TrimSpace(login))
	if !loginShape.MatchString(login) {
		return "", ErrBadLogin
	}
	if err := checkPassword(password); err != nil {
		return "", err
	}
	id, err := s.store.UseInvite(ctx, hashToken(token), login, hashPassword(password), s.now())
	if err != nil {
		return "", err
	}
	return s.startSignIn(ctx, id)
}

func (s *Service) Users(ctx context.Context, by User) ([]User, error) {
	if !by.Admin {
		return nil, ErrNotAllowed
	}
	return s.store.Users(ctx)
}

func (s *Service) SetDisabled(ctx context.Context, by User, id int64, disabled bool) error {
	if !by.Admin || by.ID == id {
		return ErrNotAllowed
	}
	return s.store.SetDisabled(ctx, id, disabled)
}

func (s *Service) startSignIn(ctx context.Context, userID int64) (string, error) {
	token := newToken()
	return token, s.store.AddSignIn(ctx, userID, hashToken(token), s.now().Add(signInLife))
}

func checkPassword(password string) error {
	if len([]rune(password)) < minPasswordLength || len(password) > maxPasswordLength {
		return ErrWeakPassword
	}
	return nil
}

func newToken() string {
	raw := make([]byte, tokenBytes)
	_, _ = rand.Read(raw)
	return base64.RawURLEncoding.EncodeToString(raw)
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
