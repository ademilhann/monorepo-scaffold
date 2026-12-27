package web

import (
	"context"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"ms-requests/internal/account"
	"ms-requests/internal/request"
)

const pictureType = "image/png"

type requestCard struct {
	request.Place
	ID             int64           `json:"id"`
	Title          string          `json:"title"`
	Owner          string          `json:"owner"`
	Status         request.Status  `json:"status"`
	Working        bool            `json:"working"`
	StopReason     string          `json:"stopReason,omitempty"`
	CanRetry       bool            `json:"canRetry"`
	Waiting        bool            `json:"waiting"`
	CreatedAt      time.Time       `json:"createdAt"`
	CostCents      int64           `json:"costCents,omitempty"`
	PRURL          string          `json:"prUrl,omitempty"`
	PublishProblem string          `json:"publishProblem,omitempty"`
	Mine           bool            `json:"mine"`
	EndedIn        request.Status  `json:"endedIn,omitempty"`
	FollowsID      int64           `json:"followsId,omitempty"`
	Verdict        request.Verdict `json:"verdict,omitempty"`
	BuildSeconds   int64           `json:"buildSeconds,omitempty"`
	MovedAt        *time.Time      `json:"movedAt,omitempty"`
}

type requestPage struct {
	requestCard
	Messages []request.Message `json:"messages"`
	Steps    []request.Step    `json:"steps,omitempty"`

	UsualBuildSeconds int64 `json:"usualBuildSeconds,omitempty"`
}

func viewerOf(user account.User) request.Viewer {
	return request.Viewer{ID: user.ID, Admin: user.Admin}
}

func cardOf(r *request.Request, place request.Place, user account.User) requestCard {
	card := requestCard{
		Place: place,
		ID:    r.ID, Title: r.Title, Owner: r.OwnerName, Status: r.Status, Working: r.Working, CreatedAt: r.CreatedAt,
		CanRetry: r.Status == request.Stopped && r.ApprovedAt != nil, Waiting: r.PendingCall != "",
		Mine: r.OwnerID == user.ID, FollowsID: r.FollowsID, Verdict: r.Verdict, MovedAt: r.MovedAt, BuildSeconds: r.SpentIn[request.Building],
	}
	if r.FinishedAt != nil {
		card.EndedIn = r.EndedIn
	}
	if r.Status == request.Stopped {
		card.StopReason = r.StopReason
	}
	if user.Admin {
		card.CostCents, card.PRURL = r.CostCents, r.PRURL
		if r.Status == request.Review {
			card.PublishProblem = r.StopReason
		}
	}
	return card
}

func (s *Server) listRequests(w http.ResponseWriter, r *http.Request, user account.User) {
	requests, err := s.requests.List(r.Context(), viewerOf(user))
	if err != nil {
		fail(w, r, err)
		return
	}
	places, err := s.shelves.Places(r.Context(), viewerOf(user))
	if err != nil {
		fail(w, r, err)
		return
	}
	cards := make([]requestCard, len(requests))
	for i, found := range requests {
		cards[i] = cardOf(found, places[found.ID], user)
	}
	answer(w, cards)
}

type opening struct {
	request.Opening
	FolderID int64 `json:"folderId"`
}

func (s *Server) openRequest(w http.ResponseWriter, r *http.Request, user account.User) {
	var given opening
	if !readBody(w, r, &given) {
		return
	}
	opened, err := s.requests.Open(r.Context(), viewerOf(user), given.Opening)
	if err != nil {
		fail(w, r, err)
		return
	}
	if given.FolderID != 0 {
		if err := s.shelves.Put(r.Context(), viewerOf(user), opened.ID, request.Place{FolderID: given.FolderID}); err != nil {
			slog.Warn("a new request stayed outside its folder", "request", opened.ID, "error", err)
		}
	}
	answer(w, map[string]int64{"id": opened.ID})
}

func (s *Server) answerPage(w http.ResponseWriter, r *http.Request, user account.User) {
	found, messages, err := s.requests.View(r.Context(), viewerOf(user), idOf(r))
	if err != nil {
		fail(w, r, err)
		return
	}
	places, err := s.shelves.Places(r.Context(), viewerOf(user))
	if err != nil {
		fail(w, r, err)
		return
	}
	page := requestPage{requestCard: cardOf(found, places[found.ID], user), Messages: messages}
	if found.Status == request.Building {
		if page.Steps, err = s.requests.Steps(r.Context(), viewerOf(user), found.ID); err != nil {
			fail(w, r, err)
			return
		}
	}
	if found.Status == request.Building || found.Status == request.Summary {
		if page.UsualBuildSeconds, err = s.requests.UsualBuild(r.Context()); err != nil {
			fail(w, r, err)
			return
		}
	}
	s.announcer.Saw(viewerOf(user), found.ID)
	answer(w, page)
}

func (s *Server) say(w http.ResponseWriter, r *http.Request, user account.User) {
	var given request.Said
	if !readBody(w, r, &given) {
		return
	}
	if err := s.requests.Say(r.Context(), viewerOf(user), idOf(r), given); err != nil {
		fail(w, r, err)
		return
	}
	s.answerPage(w, r, user)
}

func (s *Server) judge(w http.ResponseWriter, r *http.Request, user account.User) {
	var given struct{ Verdict request.Verdict }
	if !readBody(w, r, &given) {
		return
	}
	if err := s.requests.Judge(r.Context(), viewerOf(user), idOf(r), given.Verdict); err != nil {
		fail(w, r, err)
		return
	}
	s.answerPage(w, r, user)
}

func (s *Server) steps(w http.ResponseWriter, r *http.Request, user account.User) {
	steps, err := s.requests.Steps(r.Context(), viewerOf(user), idOf(r))
	if err != nil {
		fail(w, r, err)
		return
	}
	answer(w, slices.Concat([]request.Step{}, steps))
}

func (s *Server) news(w http.ResponseWriter, r *http.Request, _ account.User) {
	news, err := s.requests.News(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	answer(w, news)
}

func (s *Server) act(step func(context.Context, request.Viewer, int64) error) userHandler {
	return func(w http.ResponseWriter, r *http.Request, user account.User) {
		if err := step(r.Context(), viewerOf(user), idOf(r)); err != nil {
			fail(w, r, err)
			return
		}
		s.answerPage(w, r, user)
	}
}

func (s *Server) screenshot(w http.ResponseWriter, r *http.Request, user account.User) {
	picture, err := s.requests.Screenshot(r.Context(), viewerOf(user), idOf(r), r.PathValue("file"))
	if err != nil {
		fail(w, r, err)
		return
	}
	if http.DetectContentType(picture) != pictureType {
		fail(w, r, request.ErrNotFound)
		return
	}
	serve(w, pictureType, picture)
}

func (s *Server) metrics(w http.ResponseWriter, r *http.Request, user account.User) {
	metrics, err := s.requests.Metrics(r.Context(), viewerOf(user))
	if err != nil {
		fail(w, r, err)
		return
	}
	answer(w, metrics)
}

func idOf(r *http.Request) int64 {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		return 0
	}
	return id
}
