package github

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"sf-requests/internal/briefing"
	"sf-requests/internal/request"
)

const (
	dispatches = "POST /repos/owner/repo/actions/workflows/build-request.yml/dispatches"
	runs       = "GET /repos/owner/repo/actions/workflows/build-request.yml/runs"
)

type drawer map[string][]byte

func (d drawer) Session(_ context.Context, id string) ([]byte, error) { return d[id], nil }
func (d drawer) SaveSession(_ context.Context, id string, state []byte) error {
	d[id] = state
	return nil
}

func zipped(t *testing.T, files map[string]string) string {
	t.Helper()
	var raw bytes.Buffer
	archive := zip.NewWriter(&raw)
	for name, content := range files {
		entry, err := archive.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = entry.Write([]byte(content))
	}
	if err := archive.Close(); err != nil {
		t.Fatal(err)
	}
	return raw.String()
}

type clock struct{ now time.Time }

func (c *clock) later() { c.now = c.now.Add(lookEvery) }

func newWorkshop(t *testing.T) (*hub, *Workshop, *clock, string) {
	t.Helper()
	fake, repository := newRepository(t, "", map[string]string{dispatches: ``, runs: `{"workflow_runs":[]}`})
	watch := &clock{now: time.Now()}
	repository.app.now = func() time.Time { return watch.now }
	workshop := repository.Workshop(briefing.Place{Branch: "main", Rules: request.Rules{Product: "Shop", Scopes: []request.Scope{{Name: "shop-ui"}}}}, drawer{})
	id, err := workshop.Start(t.Context(), "Request 1")
	if err != nil {
		t.Fatal(err)
	}
	return fake, workshop, watch, id
}

func inputsOf(t *testing.T, fake *hub) map[string]string {
	t.Helper()
	var sent struct {
		Ref    string
		Inputs map[string]string
	}
	if err := json.Unmarshal([]byte(fake.bodies[dispatches]), &sent); err != nil || sent.Ref != "main" {
		t.Fatalf("sent %q, %v", fake.bodies[dispatches], err)
	}
	return sent.Inputs
}

func (h *hub) finish(t *testing.T, name, conclusion string, files map[string]string) {
	t.Helper()
	h.responses[runs] = `{"workflow_runs":[{"id":6,"display_title":"Request someone-else.1","status":"queued"},{"id":7,"display_title":"Request ` + name + `","status":"completed","conclusion":"` + conclusion + `","updated_at":"2026-12-29T12:00:00Z"}]}`
	h.responses["GET /repos/owner/repo/actions/runs/7"] = `{"id":7,"status":"completed","conclusion":"` + conclusion + `","updated_at":"2026-12-29T12:00:00Z"}`
	h.responses["GET /repos/owner/repo/actions/runs/7/artifacts"] = `{"artifacts":[{"id":70}]}`
	h.responses["GET /repos/owner/repo/actions/artifacts/70/zip"] = zipped(t, files)
}

func feedOf(t *testing.T, workshop *Workshop, id string) request.Feed {
	t.Helper()
	feed, err := workshop.Read(t.Context(), id, time.Time{})
	if err != nil {
		t.Fatal(err)
	}
	return feed
}

func TestABuildRunsInThePipelineAndHandsOverItsFiles(t *testing.T) {
	fake, workshop, watch, id := newWorkshop(t)
	if err := workshop.Send(t.Context(), id, request.Outgoing{Text: "Build request 1"}, []request.Attachment{
		{Name: "a.png", Type: "image/png"}, {Name: "notes.md", Type: "text/markdown", Content: []byte("the notes")},
	}); err != nil {
		t.Fatal(err)
	}
	inputs := inputsOf(t, fake)
	for _, part := range []string{"Build request 1", "submit_result", "report_blocked", "Shop", "a.png", "the notes"} {
		if !strings.Contains(inputs["order"], part) {
			t.Errorf("%q is missing in the order", part)
		}
	}
	if inputs["session"] != id+".1" || inputs["previous"] != "" {
		t.Errorf("session %q, previous %q", inputs["session"], inputs["previous"])
	}
	if feed := feedOf(t, workshop, id); feed.State != request.SessionRunning {
		t.Errorf("state %s", feed.State)
	}

	fake.finish(t, id+".1", "success", map[string]string{resultFile: `{"tool":"submit_result","input":{"type":"feat"}}`, "change.patch": "the patch"})
	if feed := feedOf(t, workshop, id); feed.State != request.SessionRunning {
		t.Error("GitHub was asked again at once")
	}
	watch.later()
	feed := feedOf(t, workshop, id)
	if feed.State != request.SessionEnded || len(feed.Entries) != 1 || feed.Entries[0].Call.Name != "submit_result" || string(feed.Entries[0].Call.Input) != `{"type":"feat"}` {
		t.Fatalf("feed %+v", feed)
	}
	outputs, err := workshop.Outputs(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	if patch, err := workshop.Download(t.Context(), outputs["change.patch"]); err != nil || string(patch) != "the patch" {
		t.Errorf("patch %q, %v", patch, err)
	}

	fake.bodies[dispatches] = ""
	if err := workshop.Send(t.Context(), id, request.Outgoing{CallID: feed.Entries[0].ID, Text: "Shown."}, nil); err != nil || fake.bodies[dispatches] != "" {
		t.Errorf("a plain receipt started a run: %v", err)
	}
	if err := workshop.Send(t.Context(), id, request.Outgoing{CallID: feed.Entries[0].ID, Text: "scope is unknown", IsError: true}, nil); err != nil {
		t.Fatal(err)
	}
	again := inputsOf(t, fake)
	if again["session"] != id+".2" || again["previous"] != "7" || !strings.Contains(again["order"], "Build request 1") || !strings.HasSuffix(again["order"], "scope is unknown") {
		t.Errorf("second round %+v", again)
	}
	if feed := feedOf(t, workshop, id); feed.State != request.SessionRunning {
		t.Errorf("state %s", feed.State)
	}
}

func TestARunThatFailsOrNeverStartsBreaksTheSession(t *testing.T) {
	fake, workshop, watch, id := newWorkshop(t)
	if err := workshop.Send(t.Context(), id, request.Outgoing{Text: "Build"}, nil); err != nil {
		t.Fatal(err)
	}
	watch.now = watch.now.Add(patienceForRun + time.Second)
	if feed := feedOf(t, workshop, id); feed.State != request.SessionBroken {
		t.Errorf("a run that never came: %s", feed.State)
	}
	fake.finish(t, id+".1", "failure", nil)
	watch.later()
	if feed := feedOf(t, workshop, id); feed.State != request.SessionBroken {
		t.Errorf("a run that failed: %s", feed.State)
	}
}

func TestARunWithoutAResultIsOnlyOver(t *testing.T) {
	fake, workshop, _, id := newWorkshop(t)
	if err := workshop.Send(t.Context(), id, request.Outgoing{Text: "Build"}, nil); err != nil {
		t.Fatal(err)
	}
	fake.finish(t, id+".1", "success", map[string]string{"notes.txt": "done"})
	if feed := feedOf(t, workshop, id); feed.State != request.SessionEnded || len(feed.Entries) != 0 {
		t.Errorf("feed %+v", feed)
	}
	fake.responses["GET /repos/owner/repo/actions/runs/9/artifacts"] = `{"artifacts":[{"id":90,"expired":true}]}`
	for _, file := range []string{"run-9-change.patch", "run-7-nothing.png", "file_of_another"} {
		if _, err := workshop.Download(t.Context(), file); !errors.Is(err, request.ErrFileGone) {
			t.Errorf("%s: got %v", file, err)
		}
	}
}

func TestALongOrderKeepsWhatIsWantedNow(t *testing.T) {
	fake, workshop, _, id := newWorkshop(t)
	for _, text := range []string{strings.Repeat("ä", maxOrder), "make it blue"} {
		if err := workshop.Send(t.Context(), id, request.Outgoing{Text: text}, nil); err != nil {
			t.Fatal(err)
		}
	}
	if order := inputsOf(t, fake)["order"]; len(order) > maxOrder+100 || !strings.HasSuffix(order, "make it blue") {
		t.Errorf("%d bytes that end with %q", len(order), order[len(order)-20:])
	}
}
