package web

import (
	"net/http"

	"sf-requests/internal/account"
	"sf-requests/internal/request"
)

type named struct {
	Name string `json:"name"`
}

func (s *Server) folders(w http.ResponseWriter, r *http.Request, user account.User) {
	folders, err := s.shelves.Folders(r.Context(), viewerOf(user))
	if err != nil {
		fail(w, r, err)
		return
	}
	answer(w, folders)
}

func (s *Server) addFolder(w http.ResponseWriter, r *http.Request, user account.User) {
	var given named
	if !readBody(w, r, &given) {
		return
	}
	folder, err := s.shelves.AddFolder(r.Context(), viewerOf(user), given.Name)
	if err != nil {
		fail(w, r, err)
		return
	}
	answer(w, folder)
}

func (s *Server) renameFolder(w http.ResponseWriter, r *http.Request, user account.User) {
	var given named
	if !readBody(w, r, &given) {
		return
	}
	finish(w, r, s.shelves.RenameFolder(r.Context(), viewerOf(user), idOf(r), given.Name))
}

func (s *Server) removeFolder(w http.ResponseWriter, r *http.Request, user account.User) {
	finish(w, r, s.shelves.RemoveFolder(r.Context(), viewerOf(user), idOf(r)))
}

func (s *Server) putRequest(w http.ResponseWriter, r *http.Request, user account.User) {
	var place request.Place
	if !readBody(w, r, &place) {
		return
	}
	finish(w, r, s.shelves.Put(r.Context(), viewerOf(user), idOf(r), place))
}

func finish(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
