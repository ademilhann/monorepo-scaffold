package web

import (
	"net/http"

	"sf-requests/internal/account"
	"sf-requests/internal/request"
)

type noticePage struct {
	PublicKey string           `json:"publicKey"`
	Choices   []request.Choice `json:"choices"`
}

func (s *Server) notices(w http.ResponseWriter, r *http.Request, user account.User) {
	choices, err := s.announcer.Choices(r.Context(), viewerOf(user))
	if err != nil {
		fail(w, r, err)
		return
	}
	answer(w, noticePage{PublicKey: s.announcer.PublicKey(), Choices: choices})
}

func (s *Server) chooseNotice(w http.ResponseWriter, r *http.Request, user account.User) {
	var choice request.Choice
	if !readBody(w, r, &choice) {
		return
	}
	finish(w, r, s.announcer.Choose(r.Context(), viewerOf(user), choice))
}

func (s *Server) addDevice(w http.ResponseWriter, r *http.Request, user account.User) {
	var device request.Device
	if !readBody(w, r, &device) {
		return
	}
	finish(w, r, s.announcer.Register(r.Context(), viewerOf(user), device))
}

func (s *Server) removeDevice(w http.ResponseWriter, r *http.Request, _ account.User) {
	var device request.Device
	if !readBody(w, r, &device) {
		return
	}
	finish(w, r, s.announcer.Forget(r.Context(), device.Endpoint))
}
