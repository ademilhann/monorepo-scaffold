package request

import (
	"encoding/json"
	"errors"
	"strings"
)

const (
	maxTextLength  = 8000
	maxAttachments = 4
)

var ErrTooManyAttachments = errors.New("You can add at most 4 files to a message.")

type Said struct {
	Text      string     `json:"text"`
	Pictures  []string   `json:"pictures"`
	Documents []Document `json:"documents"`
}

type Document struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type attached struct {
	Pictures  []string   `json:"pictures,omitempty"`
	Documents []Document `json:"documents,omitempty"`
}

func (a attached) ids() []string {
	ids := append([]string{}, a.Pictures...)
	for _, document := range a.Documents {
		ids = append(ids, document.ID)
	}
	return ids
}

func (s Said) attached() attached {
	return attached{Pictures: s.Pictures, Documents: s.Documents}
}

func (s Said) attachments() []string {
	return s.attached().ids()
}

func (s Said) clean() (Said, error) {
	s.Text = strings.TrimSpace(s.Text)
	if s.Text == "" {
		return Said{}, ErrEmptyText
	}
	if len([]rune(s.Text)) > maxTextLength {
		return Said{}, ErrTextTooLong
	}
	if len(s.attachments()) > maxAttachments {
		return Said{}, ErrTooManyAttachments
	}
	documents := make([]Document, len(s.Documents))
	for i, document := range s.Documents {
		documents[i] = Document{ID: document.ID, Name: fileName(document.Name)}
	}
	s.Documents = documents
	return s, nil
}

func (m Message) attachments() []string {
	var found attached
	if len(m.Payload) == 0 || json.Unmarshal(m.Payload, &found) != nil {
		return nil
	}
	return found.ids()
}
