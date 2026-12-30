package github

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"sf-requests/internal/briefing"
	"sf-requests/internal/request"
)

const (
	workflowFile   = "build-request.yml"
	artifactName   = "request-result"
	resultFile     = "result.json"
	runName        = "Request "
	filePrefix     = "run"
	maxOrder       = 60_000
	maxArchive     = 80 << 20
	maxOutput      = 20 << 20
	lookEvery      = 20 * time.Second
	patienceForRun = 10 * time.Minute
	keptArchives   = 4
	runCompleted   = "completed"
	runSucceeded   = "success"
)

var building = permissions{"actions": "write"}

type Sessions interface {
	Session(ctx context.Context, id string) ([]byte, error)
	SaveSession(ctx context.Context, id string, state []byte) error
}

type Workshop struct {
	repository *Repository
	place      briefing.Place
	sessions   Sessions
	mu         sync.Mutex
	looks      map[string]look
	archives   map[int64]map[string][]byte
}

type look struct {
	at   time.Time
	feed request.Feed
}

type job struct {
	Order    string    `json:"order"`
	Round    int       `json:"round"`
	Run      int64     `json:"run"`
	Previous int64     `json:"previous"`
	SentAt   time.Time `json:"sentAt"`
}

type run struct {
	ID         int64
	Title      string `json:"display_title"`
	Status     string
	Conclusion string
	UpdatedAt  time.Time `json:"updated_at"`
}

type handedOver struct {
	Tool  string          `json:"tool"`
	Input json.RawMessage `json:"input"`
}

func (r *Repository) Workshop(place briefing.Place, sessions Sessions) *Workshop {
	return &Workshop{repository: r, place: place, sessions: sessions, looks: map[string]look{}, archives: map[int64]map[string][]byte{}}
}

func (w *Workshop) Start(ctx context.Context, _ string) (string, error) {
	id := rand.Text()
	return id, w.save(ctx, id, job{})
}

func (w *Workshop) Send(ctx context.Context, id string, outgoing request.Outgoing, attachments []request.Attachment) error {
	if outgoing.CallID != "" && !outgoing.IsError {
		return nil
	}
	current, err := w.load(ctx, id)
	if err != nil {
		return err
	}
	order := current.Order
	if order == "" {
		current.Order = w.firstOrder(outgoing.Text, attachments)
		order = current.Order
	} else {
		order = shortened(order, maxOrder-len(outgoing.Text)-len(nextRound)) + nextRound + outgoing.Text
	}
	if current.Run != 0 {
		current.Previous = current.Run
	}
	current.Run = 0
	current.Round++
	current.SentAt = w.repository.app.now()
	if err := w.save(ctx, id, current); err != nil {
		return err
	}
	w.forget(id)
	return w.dispatch(ctx, nameOf(id, current.Round), order, current.Previous)
}

const nextRound = "\n\nThis work was started before, and what was finished is in the checkout already. Go on from there and hand over the whole change again. What is wanted now:\n"

func (w *Workshop) firstOrder(text string, attachments []request.Attachment) string {
	var order strings.Builder
	order.WriteString(briefing.LeadInPipeline(w.place, answersFor(w.place.Rules)))
	order.WriteString("\n\nYour task\n\n" + text)
	for _, attachment := range attachments {
		if attachment.IsPicture() || attachment.Type == request.PDF {
			fmt.Fprintf(&order, "\n\n(The requester also added %s. It cannot be passed on to you; the summary holds what it means.)", attachment.Name)
			continue
		}
		fmt.Fprintf(&order, "\n\nFile %s of the requester:\n%s", attachment.Name, attachment.Text())
	}
	return shortened(order.String(), maxOrder)
}

func shortened(text string, limit int) string {
	if len(text) <= limit {
		return text
	}
	return strings.ToValidUTF8(text[:max(0, limit)], "") + "\n(The rest was too long and is left out.)"
}

func answersFor(rules request.Rules) string {
	var answers []string
	for _, tool := range briefing.LeadTools(rules) {
		if tool.Name == "report_progress" {
			continue
		}
		schema, _ := json.Marshal(tool.Schema())
		answers = append(answers, fmt.Sprintf("{\"tool\": %q, \"input\": ...}: %s\nSchema of the input: %s", tool.Name, tool.Description, schema))
	}
	return strings.Join(answers, "\n\n")
}

func nameOf(id string, round int) string {
	return fmt.Sprintf("%s.%d", id, round)
}

func (w *Workshop) dispatch(ctx context.Context, name, order string, previous int64) error {
	inputs := map[string]string{"session": name, "order": order}
	if previous != 0 {
		inputs["previous"] = strconv.FormatInt(previous, 10)
	}
	return w.call(ctx, http.MethodPost, "/actions/workflows/"+workflowFile+"/dispatches", map[string]any{"ref": w.place.Branch, "inputs": inputs}, nil)
}

func (w *Workshop) call(ctx context.Context, method, rest string, body, into any) error {
	app := w.repository.app
	token, err := app.token(ctx, building)
	if err != nil {
		return err
	}
	return app.call(ctx, token, method, app.repoPath(rest), body, into)
}

func (w *Workshop) Read(ctx context.Context, id string, _ time.Time) (request.Feed, error) {
	now := w.repository.app.now()
	if last, known := w.lastLook(id); known && now.Sub(last.at) < lookEvery {
		return last.feed, nil
	}
	feed, err := w.lookAt(ctx, id)
	if err != nil {
		return request.Feed{}, err
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	w.looks[id] = look{at: now, feed: feed}
	return feed, nil
}

func (w *Workshop) lookAt(ctx context.Context, id string) (request.Feed, error) {
	current, err := w.load(ctx, id)
	if err != nil {
		return request.Feed{}, err
	}
	if current.Round == 0 {
		return request.Feed{State: request.SessionEnded}, nil
	}
	found, err := w.runOf(ctx, id, current)
	if err != nil {
		return request.Feed{}, err
	}
	switch {
	case found == nil && w.repository.app.now().Sub(current.SentAt) > patienceForRun:
		return request.Feed{State: request.SessionBroken}, nil
	case found == nil || found.Status != runCompleted:
		return request.Feed{State: request.SessionRunning}, nil
	case found.Conclusion != runSucceeded:
		return request.Feed{State: request.SessionBroken}, nil
	}
	return w.resultOf(ctx, nameOf(id, current.Round), *found)
}

func (w *Workshop) runOf(ctx context.Context, id string, current job) (*run, error) {
	if current.Run != 0 {
		var found run
		return &found, w.call(ctx, http.MethodGet, fmt.Sprintf("/actions/runs/%d", current.Run), nil, &found)
	}
	var page struct {
		Runs []run `json:"workflow_runs"`
	}
	query := url.Values{"event": {"workflow_dispatch"}, "per_page": {strconv.Itoa(pageSize)}}
	if err := w.call(ctx, http.MethodGet, "/actions/workflows/"+workflowFile+"/runs?"+query.Encode(), nil, &page); err != nil {
		return nil, err
	}
	for _, found := range page.Runs {
		if found.Title == runName+nameOf(id, current.Round) {
			current.Run = found.ID
			return &found, w.save(ctx, id, current)
		}
	}
	return nil, nil
}

func (w *Workshop) resultOf(ctx context.Context, name string, found run) (request.Feed, error) {
	ended := request.Feed{State: request.SessionEnded}
	files, err := w.archive(ctx, found.ID)
	if errors.Is(err, request.ErrFileGone) {
		return ended, nil
	}
	if err != nil {
		return request.Feed{}, err
	}
	var result handedOver
	if json.Unmarshal(files[resultFile], &result) != nil || result.Tool == "" {
		return ended, nil
	}
	ended.Entries = []request.Entry{{ID: name, At: found.UpdatedAt, Call: &request.Call{Name: result.Tool, Input: result.Input}}}
	return ended, nil
}

func (w *Workshop) Interrupt(ctx context.Context, id string) error {
	current, err := w.load(ctx, id)
	if err != nil {
		return err
	}
	found, err := w.runOf(ctx, id, current)
	if err != nil || found == nil || found.Status == runCompleted {
		return err
	}
	return w.call(ctx, http.MethodPost, fmt.Sprintf("/actions/runs/%d/cancel", found.ID), nil, nil)
}

func (w *Workshop) Outputs(ctx context.Context, id string) (map[string]string, error) {
	current, err := w.load(ctx, id)
	if err != nil || current.Run == 0 {
		return nil, err
	}
	files, err := w.archive(ctx, current.Run)
	if err != nil {
		return nil, err
	}
	ids := map[string]string{}
	for name := range files {
		ids[name] = fmt.Sprintf("%s-%d-%s", filePrefix, current.Run, name)
	}
	return ids, nil
}

func (w *Workshop) Download(ctx context.Context, fileID string) ([]byte, error) {
	parts := strings.SplitN(fileID, "-", 3)
	if len(parts) != 3 || parts[0] != filePrefix {
		return nil, request.ErrFileGone
	}
	id, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil {
		return nil, request.ErrFileGone
	}
	files, err := w.archive(ctx, id)
	if err != nil {
		return nil, err
	}
	content, known := files[parts[2]]
	if !known {
		return nil, request.ErrFileGone
	}
	return content, nil
}

func (w *Workshop) archive(ctx context.Context, id int64) (map[string][]byte, error) {
	w.mu.Lock()
	files, known := w.archives[id]
	w.mu.Unlock()
	if known {
		return files, nil
	}
	var page struct {
		Artifacts []struct {
			ID      int64
			Expired bool
		}
	}
	if err := w.call(ctx, http.MethodGet, fmt.Sprintf("/actions/runs/%d/artifacts?name=%s", id, artifactName), nil, &page); err != nil {
		return nil, err
	}
	if len(page.Artifacts) == 0 || page.Artifacts[0].Expired {
		return nil, request.ErrFileGone
	}
	app := w.repository.app
	token, err := app.token(ctx, building)
	if err != nil {
		return nil, err
	}
	raw, err := app.download(ctx, token, app.repoPath(fmt.Sprintf("/actions/artifacts/%d/zip", page.Artifacts[0].ID)), maxArchive)
	if err != nil {
		return nil, err
	}
	if files, err = unpacked(raw); err != nil {
		return nil, err
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if len(w.archives) >= keptArchives {
		clear(w.archives)
	}
	w.archives[id] = files
	return files, nil
}

func unpacked(raw []byte) (map[string][]byte, error) {
	archive, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		return nil, err
	}
	files := map[string][]byte{}
	room := int64(maxArchive)
	for _, file := range archive.File {
		if file.FileInfo().IsDir() {
			continue
		}
		content, err := readEntry(file, min(maxOutput, room))
		if err != nil {
			return nil, err
		}
		room -= int64(len(content))
		files[path.Base(file.Name)] = content
	}
	return files, nil
}

func readEntry(file *zip.File, limit int64) ([]byte, error) {
	open, err := file.Open()
	if err != nil {
		return nil, err
	}
	defer open.Close()
	content, err := io.ReadAll(io.LimitReader(open, limit+1))
	if err == nil && int64(len(content)) > limit {
		return nil, fmt.Errorf("%s is too large", file.Name)
	}
	return content, err
}

func (w *Workshop) lastLook(id string) (look, bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	last, known := w.looks[id]
	return last, known
}

func (w *Workshop) forget(id string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	delete(w.looks, id)
}

func (w *Workshop) load(ctx context.Context, id string) (job, error) {
	var current job
	raw, err := w.sessions.Session(ctx, id)
	if err != nil {
		return current, err
	}
	return current, json.Unmarshal(raw, &current)
}

func (w *Workshop) save(ctx context.Context, id string, current job) error {
	raw, err := json.Marshal(current)
	if err != nil {
		return err
	}
	return w.sessions.SaveSession(ctx, id, raw)
}
