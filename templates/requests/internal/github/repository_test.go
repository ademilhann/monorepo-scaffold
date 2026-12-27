package github

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"ms-requests/internal/repotest"
	"ms-requests/internal/request"
)

const page = "code/shop/shop-ui/src/page.ts"

var testRules = request.Rules{OpenPaths: []string{"code/shop/shop-ui/src/*", "code/shop/shop-mobile/assets/*"}}

type hub struct {
	bodies    map[string]string
	responses map[string]string
}

func (h *hub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)
	call := r.Method + " " + r.URL.Path
	h.bodies[call] = string(body)
	response, known := h.responses[call]
	if !known {
		http.Error(w, `{"message":"no such page"}`, http.StatusNotFound)
		return
	}
	io.WriteString(w, response)
}

func newRepository(t *testing.T, remote string, responses map[string]string) (*hub, *Repository) {
	fake := &hub{bodies: map[string]string{}, responses: map[string]string{
		"GET /repos/owner/repo/installation":                  `{"id":5}`,
		"POST /app/installations/5/access_tokens":             `{"token":"minted"}`,
		"GET /repos/owner/repo/pulls":                         `[]`,
		"POST /repos/owner/repo/pulls":                        `{"number":12,"html_url":"https://github.com/owner/repo/pull/12"}`,
		"POST /repos/owner/repo/pulls/12/requested_reviewers": `{}`,
	}}
	for call, response := range responses {
		fake.responses[call] = response
	}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	encoded := pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)})
	repository, err := New(Config{
		AppID: "1", PrivateKey: string(encoded), Owner: "owner", Name: "repo", Branch: "main", Approvers: []string{"approver"}, Rules: testRules, APIURL: server.URL, RemoteURL: remote,
	}, time.Now)
	if err != nil {
		t.Fatal(err)
	}
	return fake, repository
}

func git(t *testing.T, folder string, arguments ...string) string {
	t.Helper()
	command := exec.Command("git", append([]string{"-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"}, arguments...)...)
	command.Dir = folder
	output, err := command.CombinedOutput()
	if err != nil {
		t.Fatalf("git %v: %v\n%s", arguments, err, output)
	}
	return string(output)
}

func write(t *testing.T, folder, file, content string) {
	t.Helper()
	path := filepath.Join(folder, file)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func newRemote(t *testing.T) (remote, checkout string) {
	checkout = t.TempDir()
	git(t, checkout, "init", "--quiet", "-b", "main")
	write(t, checkout, page, "one\ntwo\nthree\n")
	write(t, checkout, "Makefile", "all:\n")
	git(t, checkout, "add", "-A")
	git(t, checkout, "commit", "--quiet", "-m", "start")
	remote = filepath.Join(t.TempDir(), "remote.git")
	git(t, checkout, "clone", "--quiet", "--bare", checkout, remote)
	return "file://" + remote, checkout
}

func patchOf(t *testing.T, checkout string, change func()) []byte {
	t.Helper()
	change()
	git(t, checkout, "add", "-A")
	patch := git(t, checkout, "diff", "--cached", "--binary")
	git(t, checkout, "reset", "--quiet", "--hard")
	return []byte(patch)
}

func TestCheckAcceptsACleanPatchInsideTheScope(t *testing.T) {
	remote, checkout := newRemote(t)
	fake, repository := newRepository(t, remote, nil)
	patch := patchOf(t, checkout, func() {
		write(t, checkout, page, "one\nTWO\nthree\n")
		write(t, checkout, "code/shop/shop-mobile/assets/a.png", "\x89PNG\x00\x01")
	})
	if err := repository.Check(t.Context(), patch); err != nil {
		t.Fatal(err)
	}
	asked := fake.bodies["POST /app/installations/5/access_tokens"]
	if !strings.Contains(asked, `"contents":"read"`) || !strings.Contains(asked, `"repositories":["repo"]`) {
		t.Errorf("token request %s", asked)
	}
}

func TestCheckExplainsWhatIsWrongWithAPatch(t *testing.T) {
	remote, checkout := newRemote(t)
	_, repository := newRepository(t, remote, nil)
	patches := map[string][]byte{
		"is empty":             []byte("\n"),
		"does not apply":       []byte(strings.Replace(string(patchOf(t, checkout, func() { write(t, checkout, page, "one\nTWO\nthree\n") })), "-two", "-other", 1)),
		"does not apply to":    []byte("not a patch"),
		"outside the folders":  patchOf(t, checkout, func() { write(t, checkout, "Makefile", "evil:\n") }),
		"links and submodules": patchOf(t, checkout, func() { os.Symlink("/etc/passwd", filepath.Join(checkout, "code/shop/shop-ui/src/link")) }),
	}
	for reason, patch := range patches {
		var problem *request.PatchError
		if err := repository.Check(t.Context(), patch); !errors.As(err, &problem) || !strings.Contains(problem.Problem, reason) {
			t.Errorf("%s: got %v", reason, err)
		}
	}
}

func TestAMoveOutOfAForbiddenFolderIsRefused(t *testing.T) {
	remote, checkout := newRemote(t)
	_, repository := newRepository(t, remote, nil)
	patch := patchOf(t, checkout, func() {
		os.Rename(filepath.Join(checkout, "Makefile"), filepath.Join(checkout, "code/shop/shop-ui/src/Makefile"))
	})
	var problem *request.PatchError
	if err := repository.Check(t.Context(), patch); !errors.As(err, &problem) || !strings.Contains(problem.Problem, "Makefile") {
		t.Errorf("got %v", err)
	}
}

func TestAnUnreachableRemoteIsNotThePatchesFault(t *testing.T) {
	_, repository := newRepository(t, "file:///nowhere.git", nil)
	var problem *request.PatchError
	if err := repository.Check(t.Context(), []byte("x")); err == nil || errors.As(err, &problem) {
		t.Errorf("got %v", err)
	}
}

func TestProposePushesOneCommitOnTheNewestMainAndOpensThePull(t *testing.T) {
	remote, checkout := newRemote(t)
	fake, repository := newRepository(t, remote, nil)
	patch := patchOf(t, checkout, func() { write(t, checkout, page, "one\nTWO\nthree\n") })
	proposal := request.Proposal{Branch: "agent/request-3", Title: "feat(shop-ui-web): x", Body: "body", Message: "feat(shop-ui-web): x\n\nmore\n", Patch: patch}
	for range 2 {
		opened, err := repository.Propose(t.Context(), proposal)
		if err != nil || opened.Number != 12 || opened.URL == "" {
			t.Fatalf("pull %+v, error %v", opened, err)
		}
	}
	folder := strings.TrimPrefix(remote, "file://")
	if content := git(t, folder, "show", "agent/request-3:"+page); content != "one\nTWO\nthree\n" {
		t.Errorf("content %q", content)
	}
	if log := git(t, folder, "log", "--format=%s|%an", "main..agent/request-3"); log != "feat(shop-ui-web): x|ms-requests\n" {
		t.Errorf("log %q", log)
	}
	var sent map[string]string
	if err := json.Unmarshal([]byte(fake.bodies["POST /repos/owner/repo/pulls"]), &sent); err != nil || sent["head"] != "agent/request-3" || sent["base"] != "main" {
		t.Errorf("pull request %v, error %v", sent, err)
	}
	if !strings.Contains(fake.bodies["POST /repos/owner/repo/pulls/12/requested_reviewers"], "approver") {
		t.Error("nobody was asked for a review")
	}
}

func TestProposeReturnsThePullThatIsAlreadyOpen(t *testing.T) {
	fake, repository := newRepository(t, "file:///nowhere.git", map[string]string{"GET /repos/owner/repo/pulls": `[{"number":9,"html_url":"u"}]`})
	opened, err := repository.Propose(t.Context(), request.Proposal{Branch: "agent/request-3"})
	if err != nil || opened.Number != 9 || fake.bodies["POST /repos/owner/repo/pulls"] != "" {
		t.Errorf("pull %+v, error %v", opened, err)
	}
}

func TestTrackFollowsThePullUntilItsReleaseReport(t *testing.T) {
	report := func(author, text string) string {
		raw, _ := json.Marshal([]map[string]any{{"user": map[string]string{"type": author}, "body": text}})
		return string(raw)
	}
	cases := map[string]struct {
		pull     string
		comments string
		want     request.PullState
	}{
		"open":              {`{"state":"open"}`, `[]`, request.PullOpen},
		"declined":          {`{"state":"closed","merged":false}`, `[]`, request.PullDeclined},
		"releasing":         {`{"state":"closed","merged":true}`, `[]`, request.PullOpen},
		"live":              {`{"state":"closed","merged":true}`, report("Bot", releaseMark+"\n✅ "+releaseDone), request.PullLive},
		"taken back":        {`{"state":"closed","merged":true}`, report("Bot", releaseMark+"\n❌ "+releaseTakenBack), request.PullReverted},
		"not finished":      {`{"state":"closed","merged":true}`, report("Bot", releaseMark+"\n⚠️ **The release is not complete.**"), request.PullOpen},
		"written by a user": {`{"state":"closed","merged":true}`, report("User", releaseMark+"\n✅ "+releaseDone), request.PullOpen},
	}
	for name, example := range cases {
		_, repository := newRepository(t, "", map[string]string{"GET /repos/owner/repo/pulls/4": example.pull, "GET /repos/owner/repo/issues/4/comments": example.comments})
		if state, err := repository.Track(t.Context(), 4); err != nil || state != example.want {
			t.Errorf("%s: state %q, error %v", name, state, err)
		}
	}
}

func TestTheReleaseReportStillSaysWhatIsLookedFor(t *testing.T) {
	report, err := os.ReadFile(filepath.Join(repotest.Root(t), "scripts/ci/release-report.sh"))
	if err != nil {
		t.Fatal(err)
	}
	for _, text := range []string{releaseDone, releaseEmpty, releaseTakenBack, releaseBroken} {
		if !strings.Contains(string(report), text) {
			t.Errorf("release-report.sh no longer writes %q", text)
		}
	}
}
