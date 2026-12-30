package web

import (
	"net"
	"net/http"
	"strconv"
	"time"

	"sf-requests/internal/account"
)

const (
	cookieName  = "request_portal_session"
	cookieLife  = 30 * 24 * time.Hour
	inviteRoute = "/invite/"
)

type userHandler func(w http.ResponseWriter, r *http.Request, user account.User)

func (s *Server) signedIn(next userHandler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user, err := s.accounts.Who(r.Context(), tokenOf(r))
		if err != nil {
			fail(w, r, err)
			return
		}
		next(w, r, user)
	}
}

func tokenOf(r *http.Request) string {
	cookie, err := r.Cookie(cookieName)
	if err != nil {
		return ""
	}
	return cookie.Value
}

func (s *Server) setCookie(w http.ResponseWriter, token string, life time.Duration) {
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: token, Path: "/", MaxAge: int(life.Seconds()),
		HttpOnly: true, Secure: s.config.Secure, SameSite: http.SameSiteStrictMode,
	})
}

func addressOf(r *http.Request) string {
	if address := r.Header.Get("X-Real-IP"); address != "" {
		return address
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

type credentials struct {
	Login    string `json:"login"`
	Password string `json:"password"`
}

func (s *Server) signIn(w http.ResponseWriter, r *http.Request) {
	var given credentials
	if !readBody(w, r, &given) {
		return
	}
	token, err := s.accounts.SignIn(r.Context(), given.Login, given.Password, addressOf(r))
	s.welcome(w, r, token, err)
}

func (s *Server) welcome(w http.ResponseWriter, r *http.Request, token string, err error) {
	if err != nil {
		fail(w, r, err)
		return
	}
	user, err := s.accounts.Who(r.Context(), token)
	if err != nil {
		fail(w, r, err)
		return
	}
	s.setCookie(w, token, cookieLife)
	answer(w, user)
}

func (s *Server) whoAmI(w http.ResponseWriter, _ *http.Request, user account.User) {
	answer(w, user)
}

func (s *Server) signOut(w http.ResponseWriter, r *http.Request) {
	if err := s.accounts.SignOut(r.Context(), tokenOf(r)); err != nil {
		fail(w, r, err)
		return
	}
	s.setCookie(w, "", -time.Second)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) invitedName(w http.ResponseWriter, r *http.Request) {
	name, err := s.accounts.InvitedName(r.Context(), r.PathValue("token"))
	if err != nil {
		fail(w, r, err)
		return
	}
	answer(w, map[string]string{"name": name})
}

func (s *Server) acceptInvite(w http.ResponseWriter, r *http.Request) {
	var given credentials
	if !readBody(w, r, &given) {
		return
	}
	token, err := s.accounts.AcceptInvite(r.Context(), r.PathValue("token"), given.Login, given.Password)
	s.welcome(w, r, token, err)
}

func (s *Server) invite(w http.ResponseWriter, r *http.Request, user account.User) {
	var given struct{ Name string }
	if !readBody(w, r, &given) {
		return
	}
	token, err := s.accounts.Invite(r.Context(), user, given.Name)
	if err != nil {
		fail(w, r, err)
		return
	}
	answer(w, map[string]string{"link": s.config.SiteURL + inviteRoute + token})
}

func (s *Server) users(w http.ResponseWriter, r *http.Request, user account.User) {
	users, err := s.accounts.Users(r.Context(), user)
	if err != nil {
		fail(w, r, err)
		return
	}
	answer(w, users)
}

func (s *Server) setDisabled(w http.ResponseWriter, r *http.Request, user account.User) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		fail(w, r, account.ErrNotFound)
		return
	}
	var given struct{ Disabled bool }
	if !readBody(w, r, &given) {
		return
	}
	if err := s.accounts.SetDisabled(r.Context(), user, id, given.Disabled); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
