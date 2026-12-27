package request

import (
	"context"
	"encoding/json"
	"slices"
	"time"
)

type memoryStore struct {
	requests map[int64]*Request
	messages map[int64][]Message
	steps    map[int64][]Step
	pictures map[string]Attachment
	spending []Spending
	builds   []int64
	files    map[int64]map[string][]byte
	spent    int64
}

func newMemoryStore() *memoryStore {
	return &memoryStore{requests: map[int64]*Request{}, messages: map[int64][]Message{}, steps: map[int64][]Step{}, pictures: map[string]Attachment{}, files: map[int64]map[string][]byte{}}
}

func clone(r *Request) *Request {
	raw, _ := json.Marshal(r)
	var copied Request
	_ = json.Unmarshal(raw, &copied)
	return &copied
}

func (m *memoryStore) Create(_ context.Context, r *Request, change Change) error {
	r.ID = int64(len(m.requests) + 1)
	m.requests[r.ID] = clone(r)
	m.messages[r.ID] = change.Messages
	return m.attach(r.ID, change.Attachments)
}

func (m *memoryStore) attach(id int64, pictures []string) error {
	for _, name := range pictures {
		picture, known := m.pictures[name]
		if !known {
			return ErrAttachmentMissing
		}
		picture.RequestID = id
		m.pictures[name] = picture
	}
	return nil
}

func (m *memoryStore) Moved(ctx context.Context, _ time.Time) ([]*Request, error) {
	return m.List(ctx, 0)
}

func (m *memoryStore) Released(ctx context.Context) ([]*Request, error) {
	all, err := m.List(ctx, 0)
	return slices.DeleteFunc(all, func(r *Request) bool { return r.Status != Live }), err
}

func (m *memoryStore) BuildTimes(context.Context) ([]int64, error) {
	return m.builds, nil
}

func (m *memoryStore) Spending(context.Context, time.Time) ([]Spending, error) {
	return m.spending, nil
}

func (m *memoryStore) AddAttachment(_ context.Context, picture Attachment) error {
	m.pictures[picture.ID] = picture
	return nil
}

func (m *memoryStore) Attachment(_ context.Context, id string) (Attachment, error) {
	if picture, known := m.pictures[id]; known {
		return picture, nil
	}
	return Attachment{}, ErrAttachmentMissing
}

func (m *memoryStore) Update(_ context.Context, id int64, change func(*Request) (Change, error)) (*Request, error) {
	found, ok := m.requests[id]
	if !ok {
		return nil, ErrNotFound
	}
	r := clone(found)
	result, err := change(r)
	if err != nil {
		return nil, err
	}
	if err := m.attach(id, result.Attachments); err != nil {
		return nil, err
	}
	m.requests[id] = r
	m.messages[id] = append(m.messages[id], result.Messages...)
	m.steps[id] = append(m.steps[id], result.Steps...)
	m.spent += result.Spent
	for _, file := range result.Files {
		if m.files[id] == nil {
			m.files[id] = map[string][]byte{}
		}
		m.files[id][file.ID] = file.Content
	}
	return clone(r), nil
}

func (m *memoryStore) Find(_ context.Context, id int64) (*Request, error) {
	if r, ok := m.requests[id]; ok {
		return clone(r), nil
	}
	return nil, ErrNotFound
}

func (m *memoryStore) List(_ context.Context, ownerID int64) ([]*Request, error) {
	var list []*Request
	for _, r := range m.requests {
		if ownerID == 0 || r.OwnerID == ownerID {
			list = append(list, clone(r))
		}
	}
	return list, nil
}

func (m *memoryStore) Messages(_ context.Context, id int64) ([]Message, error) {
	return m.messages[id], nil
}

func (m *memoryStore) Steps(_ context.Context, id int64) ([]Step, error) {
	return m.steps[id], nil
}

func (m *memoryStore) File(_ context.Context, id int64, fileID string) ([]byte, error) {
	if content, kept := m.files[id][fileID]; kept {
		return content, nil
	}
	return nil, ErrFileGone
}

func (m *memoryStore) Active(_ context.Context) ([]int64, error) {
	var ids []int64
	for id, r := range m.requests {
		for _, status := range Active {
			if r.Status == status {
				ids = append(ids, id)
			}
		}
	}
	return ids, nil
}

func (m *memoryStore) Load(_ context.Context, _ time.Time) (Load, error) {
	load := Load{MonthCents: m.spent}
	for _, r := range m.requests {
		if r.Status == Review {
			load.InReview++
		}
	}
	return load, nil
}

type fakeAgents struct {
	started      []string
	sent         []Outgoing
	pictures     []Attachment
	refusesFiles bool
	feed         Feed
	files        map[string]string
	down         error
	gone         bool
	interrupted  []string
}

func (f *fakeAgents) StartChat(context.Context, string) (string, error) {
	f.started = append(f.started, "chat")
	return "sesn_chat", f.down
}

func (f *fakeAgents) StartBuild(context.Context, string) (string, error) {
	f.started = append(f.started, "build")
	return "sesn_build", f.down
}

func (f *fakeAgents) Send(_ context.Context, _ string, outgoing Outgoing, pictures []Attachment) error {
	if f.refusesFiles && len(pictures) > 0 {
		return ErrAttachmentRefused
	}
	f.pictures = append(f.pictures, pictures...)
	f.sent = append(f.sent, outgoing)
	return f.down
}

func (f *fakeAgents) Read(context.Context, string, time.Time) (Feed, error) {
	return f.feed, f.down
}

func (f *fakeAgents) Interrupt(_ context.Context, session string) error {
	f.interrupted = append(f.interrupted, session)
	return nil
}

func (f *fakeAgents) Outputs(context.Context, string) (map[string]string, error) {
	return f.files, f.down
}

func (f *fakeAgents) Download(_ context.Context, fileID string) ([]byte, error) {
	if f.gone {
		return nil, ErrFileGone
	}
	return []byte("content of " + fileID), f.down
}

type fakeRepository struct {
	problem   error
	proposals []Proposal
	state     PullState
}

func (f *fakeRepository) Check(context.Context, []byte) error {
	return f.problem
}

func (f *fakeRepository) Propose(_ context.Context, proposal Proposal) (Pull, error) {
	f.proposals = append(f.proposals, proposal)
	return Pull{Number: 331, URL: "https://example.test/331"}, f.problem
}

func (f *fakeRepository) Track(context.Context, int) (PullState, error) {
	return f.state, nil
}
