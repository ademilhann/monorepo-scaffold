package request

import (
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"
)

type Author string

const (
	User   Author = "user"
	Agent  Author = "agent"
	System Author = "system"
)

type Kind string

const (
	KindText     Kind = "text"
	KindQuestion Kind = "question"
	KindClosing  Kind = "closing"
	KindBrief    Kind = "summary"
	KindProgress Kind = "progress"
	KindOutcome  Kind = "result"
)

type Message struct {
	ID        int64           `json:"id"`
	Author    Author          `json:"author"`
	Kind      Kind            `json:"kind"`
	Text      string          `json:"text"`
	Payload   json.RawMessage `json:"payload,omitempty"`
	CreatedAt time.Time       `json:"createdAt"`
}

type Option struct {
	Label  string `json:"label"`
	Detail string `json:"detail,omitempty"`
}

type Question struct {
	Text        string   `json:"question"`
	Options     []Option `json:"options"`
	Recommended int      `json:"recommended"`
}

type Brief struct {
	Title      string   `json:"title"`
	Goal       string   `json:"goal"`
	Changes    []string `json:"changes"`
	Losses     []string `json:"losses"`
	OutOfScope []string `json:"out_of_scope"`
	Acceptance []string `json:"acceptance"`
	Notes      []string `json:"notes_for_developers"`
}

type Screenshot struct {
	File         string `json:"file"`
	Caption      string `json:"caption"`
	Before       string `json:"before,omitempty"`
	FileID       string `json:"file_id,omitempty"`
	BeforeFileID string `json:"before_file_id,omitempty"`
}

type Outcome struct {
	Type        string       `json:"type"`
	Scope       string       `json:"scope"`
	Subject     string       `json:"subject"`
	Summary     []string     `json:"summary"`
	HowToCheck  []string     `json:"how_to_check"`
	Tests       []string     `json:"tests"`
	Risks       []string     `json:"risks"`
	ManualSteps []string     `json:"manual_steps"`
	Screenshots []Screenshot `json:"screenshots"`
	PatchFileID string       `json:"patch_file_id,omitempty"`
}

const (
	minOptions = 2
	maxOptions = 5
)

var (
	commitTypes  = regexp.MustCompile(`^(feat|fix|refactor)$`)
	subjectShape = regexp.MustCompile(`^[a-z][^\n\r\[\]]*[^.\n\r\[\]]$`)
)

func (o Outcome) Header() string {
	return o.Type + "(" + o.Scope + "): " + o.Subject
}

func (q Question) check() error {
	if strings.TrimSpace(q.Text) == "" {
		return errors.New("question is empty")
	}
	if len(q.Options) < minOptions || len(q.Options) > maxOptions {
		return errors.New("give two to five options")
	}
	for _, option := range q.Options {
		if strings.TrimSpace(option.Label) == "" {
			return errors.New("an option has no label")
		}
	}
	if q.Recommended < 0 || q.Recommended >= len(q.Options) {
		return errors.New("recommended must be the index of an option, counted from 0")
	}
	return nil
}

func (b Brief) check() error {
	switch {
	case strings.TrimSpace(b.Title) == "":
		return errors.New("title is empty")
	case strings.TrimSpace(b.Goal) == "":
		return errors.New("goal is empty")
	case len(b.Changes) == 0:
		return errors.New("changes is empty")
	case len(b.Acceptance) == 0:
		return errors.New("acceptance is empty")
	}
	return nil
}

func (o Outcome) check() error {
	switch {
	case !commitTypes.MatchString(o.Type):
		return errors.New("type must be feat, fix or refactor")
	case !subjectShape.MatchString(o.Subject):
		return errors.New("subject must be one lowercase english line without brackets or a full stop")
	case len(o.Summary) == 0:
		return errors.New("summary is empty")
	case len(o.HowToCheck) == 0:
		return errors.New("how_to_check is empty")
	case len(o.Tests) == 0:
		return errors.New("tests is empty")
	}
	return nil
}

func userSaid(said Said, now time.Time) Message {
	message := Message{Author: User, Kind: KindText, Text: said.Text, CreatedAt: now}
	if len(said.attachments()) > 0 {
		message.Payload, _ = json.Marshal(said.attached())
	}
	return message
}

func AgentSaid(text string, now time.Time) Message {
	return Message{Author: Agent, Kind: KindText, Text: text, CreatedAt: now}
}

func noted(text string, now time.Time) Message {
	return Message{Author: System, Kind: KindText, Text: text, CreatedAt: now}
}

func agentShowed(kind Kind, text string, payload any, now time.Time) Message {
	message := Message{Author: Agent, Kind: kind, Text: text, CreatedAt: now}
	if payload != nil {
		message.Payload, _ = json.Marshal(payload)
	}
	return message
}
