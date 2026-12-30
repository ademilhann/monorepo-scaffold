package web

import (
	"errors"
	"io"
	"mime"
	"net/http"

	"sf-requests/internal/account"
	"sf-requests/internal/request"
)

func (s *Server) addAttachment(w http.ResponseWriter, r *http.Request, _ account.User) {
	content, err := io.ReadAll(http.MaxBytesReader(w, r.Body, request.MaxAttachmentBytes))
	var tooLarge *http.MaxBytesError
	switch {
	case errors.As(err, &tooLarge):
		fail(w, r, request.ErrAttachmentTooLarge)
		return
	case err != nil:
		refuse(w, http.StatusBadRequest, unreadableBody)
		return
	}
	id, err := s.requests.AddAttachment(r.Context(), r.URL.Query().Get("name"), content)
	if err != nil {
		fail(w, r, err)
		return
	}
	answer(w, map[string]string{"id": id})
}

func (s *Server) attachment(w http.ResponseWriter, r *http.Request, user account.User) {
	attachment, err := s.requests.Attachment(r.Context(), viewerOf(user), idOf(r), r.PathValue("picture"))
	if err != nil {
		fail(w, r, err)
		return
	}
	if attachment.IsPicture() {
		serve(w, attachment.Type, attachment.Content)
		return
	}
	handOver(w, attachment)
}

func serve(w http.ResponseWriter, kind string, content []byte) {
	w.Header().Set("Content-Type", kind)
	w.Header().Set("Cache-Control", "private, max-age=86400")
	_, _ = w.Write(content)
}

func handOver(w http.ResponseWriter, document request.Attachment) {
	kind := "text/plain; charset=utf-8"
	if document.Type == request.PDF {
		kind = request.PDF
	}
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": document.Name}))
	serve(w, kind, document.Content)
}
