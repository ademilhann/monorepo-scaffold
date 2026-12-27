package web

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"

	"ms-ai/internal/account"
	"ms-ai/internal/request"
)

const maxBodyBytes = 64 << 10

type message struct {
	Role string `json:"role"`
	Text string `json:"text"`
}

type problem struct {
	Code string `json:"code"`
}

type Server struct {
	Requests request.Service
	User     account.User
	Screens  http.Handler
}

func (s Server) Handler() http.Handler {
	routes := http.NewServeMux()
	routes.HandleFunc("GET /_monitoring/ready", ready)
	routes.HandleFunc("GET /api/v1/me", s.me)
	routes.HandleFunc("GET /api/v1/conversations/{id}/messages", s.history)
	routes.HandleFunc("POST /api/v1/conversations/{id}/messages", s.send)
	routes.Handle("GET /", s.Screens)
	return http.NewCrossOriginProtection().Handler(routes)
}

func ready(w http.ResponseWriter, _ *http.Request) {
	if _, err := w.Write([]byte("OK")); err != nil {
		log.Print(err)
	}
}

func (s Server) me(w http.ResponseWriter, _ *http.Request) {
	write(w, http.StatusOK, map[string]string{"name": s.User.Name})
}

func (s Server) history(w http.ResponseWriter, r *http.Request) {
	history, err := s.Requests.History(r.Context(), r.PathValue("id"))
	if err != nil {
		writeError(w, err)
		return
	}
	messages := make([]message, len(history))
	for i, one := range history {
		messages[i] = shown(one)
	}
	write(w, http.StatusOK, messages)
}

func (s Server) send(w http.ResponseWriter, r *http.Request) {
	var body message
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes)).Decode(&body); err != nil {
		write(w, http.StatusBadRequest, problem{Code: "body-unreadable"})
		return
	}
	reply, err := s.Requests.Send(r.Context(), r.PathValue("id"), body.Text)
	if err != nil {
		writeError(w, err)
		return
	}
	write(w, http.StatusOK, shown(reply))
}

func shown(one request.Message) message {
	return message{Role: string(one.Role), Text: one.Text}
}

func writeError(w http.ResponseWriter, err error) {
	if errors.Is(err, request.ErrEmptyMessage) || errors.Is(err, request.ErrTooLong) {
		write(w, http.StatusBadRequest, problem{Code: err.Error()})
		return
	}
	log.Print(err)
	write(w, http.StatusBadGateway, problem{Code: "agent-unavailable"})
}

func write(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Print(err)
	}
}
