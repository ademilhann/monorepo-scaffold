package chat

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"time"

	"sf-requests/internal/request"
)

const (
	maxFailures     = 5
	maxRounds       = 80
	microsPerCent   = 10_000
	notJSON         = "The arguments are not valid JSON. Call the tool again."
	unknownTool     = "There is no tool with this name."
	overtakenAnswer = "The person wrote something new instead of answering."
)

type session struct {
	Messages []message         `json:"messages"`
	Inbox    []message         `json:"inbox"`
	Open     map[string]string `json:"open"`
	Entries  []request.Entry   `json:"entries"`
	Micros   int64             `json:"micros"`
	Failures int               `json:"failures"`
	Rounds   int               `json:"rounds"`
}

func (s *session) hear(outgoing request.Outgoing, attachments []request.Attachment) {
	s.Rounds, s.Failures = 0, 0
	callID, waits := s.Open[outgoing.CallID]
	if !waits {
		s.Inbox = append(s.Inbox, said(outgoing.Text, attachments))
		if outgoing.CallID == "" {
			s.closeOpenCalls()
		}
		return
	}
	delete(s.Open, outgoing.CallID)
	s.Messages = append(s.Messages, answered(callID, outgoing.Text))
	if len(attachments) > 0 {
		s.Inbox = append(s.Inbox, said("The files that belong to this answer:", attachments))
	}
}

func (s *session) closeOpenCalls() {
	for entry, callID := range s.Open {
		s.Messages = append(s.Messages, answered(callID, overtakenAnswer))
		delete(s.Open, entry)
	}
}

func said(text string, attachments []request.Attachment) message {
	if len(attachments) == 0 {
		return written(userRole, text)
	}
	parts := []part{{Type: "text", Text: text}}
	for _, attachment := range attachments {
		if attachment.IsPicture() {
			parts = append(parts, part{Type: "image_url", Image: &address{URL: "data:" + attachment.Type + ";base64," + base64.StdEncoding.EncodeToString(attachment.Content)}})
			continue
		}
		parts = append(parts, part{Type: "text", Text: "File " + attachment.Name + ":\n" + attachment.Text()})
	}
	content, _ := json.Marshal(parts)
	return message{Role: userRole, Content: content}
}

func (s *session) isBroken() bool {
	return s.Failures >= maxFailures || s.Rounds >= maxRounds
}

func (s *session) cents() int64 {
	return (s.Micros + microsPerCent - 1) / microsPerCent
}

func (s *session) isDue(limit int64) bool {
	if s.isBroken() || s.cents() >= limit || len(s.Open) > 0 {
		return false
	}
	return len(s.Inbox) > 0 || len(s.Messages) > 0 && s.Messages[len(s.Messages)-1].Role != assistantRole
}

func (s *session) takeInbox() {
	s.Messages = append(s.Messages, s.Inbox...)
	s.Inbox = nil
}

func (s *session) state(limit int64) request.SessionState {
	switch {
	case s.isBroken():
		return request.SessionBroken
	case s.isDue(limit):
		return request.SessionRunning
	case len(s.Open) > 0:
		return request.SessionWaiting
	case s.cents() >= limit:
		return request.SessionOutOfCash
	}
	return request.SessionEnded
}

func (s *session) charge(used usage, price Price) {
	s.Micros += int64(float64(used.Input)*price.Input + float64(used.Output)*price.Output)
}

func (s *session) addEntry(id string, entry request.Entry, now time.Time) string {
	entry.ID = fmt.Sprintf("%s-%d", id, len(s.Entries)+1)
	entry.At = now
	s.Entries = append(s.Entries, entry)
	return entry.ID
}
