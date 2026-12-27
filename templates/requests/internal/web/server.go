package web

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"net/http"

	"ms-requests/internal/account"
	"ms-requests/internal/request"
)

const (
	maxBody         = 64 << 10
	healthy         = "OK"
	contentPolicy   = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
	unexpectedError = "Something unexpected happened. Try again in a while."
	unreadableBody  = "The request could not be read."
)

type Config struct {
	Version string
	SiteURL string
	Secure  bool
}

type Server struct {
	config    Config
	accounts  *account.Service
	requests  *request.Service
	shelves   *request.Organizer
	announcer *request.Announcer
	ready     func(context.Context) error
	screens   fs.FS
}

func NewServer(config Config, accounts *account.Service, requests *request.Service, shelves *request.Organizer, announcer *request.Announcer, ready func(context.Context) error, screens fs.FS) *Server {
	return &Server{config: config, accounts: accounts, requests: requests, shelves: shelves, announcer: announcer, ready: ready, screens: screens}
}

func (s *Server) Handler() http.Handler {
	api := http.NewServeMux()
	api.HandleFunc("POST /api/session", s.signIn)
	api.HandleFunc("GET /api/session", s.signedIn(s.whoAmI))
	api.HandleFunc("DELETE /api/session", s.signOut)
	api.HandleFunc("GET /api/invites/{token}", s.invitedName)
	api.HandleFunc("POST /api/invites/{token}", s.acceptInvite)
	api.HandleFunc("POST /api/invites", s.signedIn(s.invite))
	api.HandleFunc("GET /api/users", s.signedIn(s.users))
	api.HandleFunc("POST /api/users/{id}/disabled", s.signedIn(s.setDisabled))
	api.HandleFunc("GET /api/requests", s.signedIn(s.listRequests))
	api.HandleFunc("POST /api/requests", s.signedIn(s.openRequest))
	api.HandleFunc("GET /api/requests/{id}", s.signedIn(s.answerPage))
	api.HandleFunc("POST /api/requests/{id}/messages", s.signedIn(s.say))
	api.HandleFunc("POST /api/requests/{id}/approve", s.signedIn(s.act(s.requests.Approve)))
	api.HandleFunc("POST /api/requests/{id}/retry", s.signedIn(s.act(s.requests.Retry)))
	api.HandleFunc("POST /api/requests/{id}/accept", s.signedIn(s.act(s.requests.Accept)))
	api.HandleFunc("POST /api/requests/{id}/cancel", s.signedIn(s.act(s.requests.Cancel)))
	api.HandleFunc("GET /api/requests/{id}/screenshots/{file}", s.signedIn(s.screenshot))
	api.HandleFunc("GET /api/requests/{id}/pictures/{picture}", s.signedIn(s.attachment))
	api.HandleFunc("GET /api/requests/{id}/steps", s.signedIn(s.steps))
	api.HandleFunc("POST /api/requests/{id}/verdict", s.signedIn(s.judge))
	api.HandleFunc("GET /api/news", s.signedIn(s.news))
	api.HandleFunc("GET /api/notices", s.signedIn(s.notices))
	api.HandleFunc("PUT /api/notices", s.signedIn(s.chooseNotice))
	api.HandleFunc("POST /api/devices", s.signedIn(s.addDevice))
	api.HandleFunc("DELETE /api/devices", s.signedIn(s.removeDevice))
	api.HandleFunc("PUT /api/requests/{id}/place", s.signedIn(s.putRequest))
	api.HandleFunc("GET /api/folders", s.signedIn(s.folders))
	api.HandleFunc("POST /api/folders", s.signedIn(s.addFolder))
	api.HandleFunc("PUT /api/folders/{id}", s.signedIn(s.renameFolder))
	api.HandleFunc("DELETE /api/folders/{id}", s.signedIn(s.removeFolder))
	api.HandleFunc("GET /api/metrics", s.signedIn(s.metrics))

	root := http.NewServeMux()
	root.Handle("/api/", noStore(http.NewCrossOriginProtection().Handler(http.MaxBytesHandler(api, maxBody))))
	root.Handle("POST /api/pictures", noStore(http.NewCrossOriginProtection().Handler(s.signedIn(s.addAttachment))))
	root.HandleFunc("GET /_monitoring/live", func(w http.ResponseWriter, _ *http.Request) { sayOK(w) })
	root.HandleFunc("GET /_monitoring/ready", s.readiness)
	root.HandleFunc("GET /version.json", s.version)
	root.HandleFunc("/", s.screen)
	return withHeaders(root)
}

func (s *Server) readiness(w http.ResponseWriter, r *http.Request) {
	if err := s.ready(r.Context()); err != nil {
		slog.Error("not ready", "error", err)
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	sayOK(w)
}

func sayOK(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	_, _ = w.Write([]byte(healthy))
}

func (s *Server) version(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	answer(w, map[string]string{"version": s.config.Version})
}

func withHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", contentPolicy)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		next.ServeHTTP(w, r)
	})
}

func noStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func answer(w http.ResponseWriter, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if err := json.NewEncoder(w).Encode(body); err != nil {
		slog.Warn("could not write an answer", "error", err)
	}
}

func readBody(w http.ResponseWriter, r *http.Request, into any) bool {
	if err := json.NewDecoder(r.Body).Decode(into); err != nil {
		refuse(w, http.StatusBadRequest, unreadableBody)
		return false
	}
	return true
}

func refuse(w http.ResponseWriter, status int, text string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": text})
}

var statusOf = map[error]int{
	account.ErrWrongPassword: http.StatusForbidden,
	account.ErrTooManyTries:  http.StatusTooManyRequests,
	account.ErrSignedOut:     http.StatusUnauthorized,
	account.ErrInviteInvalid: http.StatusNotFound,
	account.ErrWeakPassword:  http.StatusBadRequest,
	account.ErrBadLogin:      http.StatusBadRequest,
	account.ErrLoginTaken:    http.StatusConflict,
	account.ErrBadName:       http.StatusBadRequest,
	account.ErrNotAllowed:    http.StatusForbidden,
	account.ErrNotFound:      http.StatusNotFound,
	request.ErrEmptyText:     http.StatusBadRequest,
	request.ErrTextTooLong:   http.StatusBadRequest,
	request.ErrNotNow:        http.StatusConflict,
	request.ErrReviewFull:    http.StatusConflict,
	request.ErrMonthSpent:    http.StatusConflict,
	request.ErrNotFound:      http.StatusNotFound,
	request.ErrFolderName:    http.StatusBadRequest,
	request.ErrFolderTaken:   http.StatusConflict,
	request.ErrFolderMissing: http.StatusNotFound,

	request.ErrNotEnded:             http.StatusConflict,
	request.ErrTooManyAttachments:   http.StatusBadRequest,
	request.ErrAttachmentType:       http.StatusBadRequest,
	request.ErrAttachmentTooLarge:   http.StatusRequestEntityTooLarge,
	request.ErrAttachmentMissing:    http.StatusNotFound,
	request.ErrAttachmentTooLong:    http.StatusBadRequest,
	request.ErrAttachmentLocked:     http.StatusBadRequest,
	request.ErrAttachmentUnreadable: http.StatusBadRequest,
	request.ErrDevice:               http.StatusBadRequest,
}

func fail(w http.ResponseWriter, r *http.Request, err error) {
	for known, status := range statusOf {
		if errors.Is(err, known) {
			refuse(w, status, known.Error())
			return
		}
	}
	slog.Error("a call failed", "path", r.Pattern, "error", err)
	refuse(w, http.StatusInternalServerError, unexpectedError)
}
