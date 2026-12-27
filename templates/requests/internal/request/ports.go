package request

import (
	"context"
	"encoding/json"
	"time"
)

type Change struct {
	Messages    []Message
	Steps       []Step
	Attachments []string
	Files       []File
	Spent       int64
}

type File struct {
	ID      string
	Content []byte
}

type Spending struct {
	Month   time.Time
	OwnerID int64
	Owner   string
	Cents   int64
}

type Store interface {
	Create(ctx context.Context, r *Request, change Change) error
	Update(ctx context.Context, id int64, change func(*Request) (Change, error)) (*Request, error)
	Find(ctx context.Context, id int64) (*Request, error)
	List(ctx context.Context, ownerID int64) ([]*Request, error)
	Messages(ctx context.Context, id int64) ([]Message, error)
	Steps(ctx context.Context, id int64) ([]Step, error)
	File(ctx context.Context, id int64, fileID string) ([]byte, error)
	Active(ctx context.Context) ([]int64, error)
	Load(ctx context.Context, now time.Time) (Load, error)
	Moved(ctx context.Context, since time.Time) ([]*Request, error)
	Released(ctx context.Context) ([]*Request, error)
	BuildTimes(ctx context.Context) ([]int64, error)
	Spending(ctx context.Context, since time.Time) ([]Spending, error)
	AddAttachment(ctx context.Context, attachment Attachment) error
	Attachment(ctx context.Context, id string) (Attachment, error)
}

type SessionState string

const (
	SessionRunning   SessionState = "running"
	SessionWaiting   SessionState = "waiting"
	SessionEnded     SessionState = "ended"
	SessionOutOfCash SessionState = "out-of-budget"
	SessionBroken    SessionState = "broken"
)

type Call struct {
	Name  string
	Input json.RawMessage
}

type Entry struct {
	ID   string
	At   time.Time
	Text string
	Call *Call
	Step *Step
}

type Feed struct {
	Entries []Entry
	State   SessionState
	Cents   int64
}

type Agents interface {
	StartChat(ctx context.Context, title string) (string, error)
	StartBuild(ctx context.Context, title string) (string, error)
	Send(ctx context.Context, session string, outgoing Outgoing, attachments []Attachment) error
	Read(ctx context.Context, session string, since time.Time) (Feed, error)
	Interrupt(ctx context.Context, session string) error
	Outputs(ctx context.Context, session string) (map[string]string, error)
	Download(ctx context.Context, fileID string) ([]byte, error)
}

type PullState string

const (
	PullOpen     PullState = "open"
	PullLive     PullState = "live"
	PullReverted PullState = "reverted"
	PullDeclined PullState = "declined"
)

type Proposal struct {
	Branch  string
	Title   string
	Body    string
	Message string
	Patch   []byte
}

type Pull struct {
	Number int
	URL    string
}

type PatchError struct {
	Problem string
}

func (e *PatchError) Error() string {
	return e.Problem
}

type Repository interface {
	Check(ctx context.Context, patch []byte) error
	Propose(ctx context.Context, proposal Proposal) (Pull, error)
	Track(ctx context.Context, number int) (PullState, error)
}
