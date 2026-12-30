package web

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"sf-requests/internal/account"
	"sf-requests/internal/dbtest"
	"sf-requests/internal/demo"
	"sf-requests/internal/push"
	"sf-requests/internal/request"
	"sf-requests/internal/store"
)

const adminPassword = "admin-password"

type site struct {
	t      *testing.T
	url    string
	engine *request.Engine
}

type visitor struct {
	site   *site
	client *http.Client
}

func openSite(t *testing.T) *site {
	t.Helper()
	database, err := store.Open(t.Context(), dbtest.FreshDatabase(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	accounts := account.NewService(store.Accounts{Store: database}, time.Now)
	if err := accounts.EnsureAdmin(t.Context(), "admin", "Admin", adminPassword); err != nil {
		t.Fatal(err)
	}
	requests := store.Requests{Store: database}
	agents, repository := demo.NewAgents(0), demo.NewRepository(0)
	screens := fstest.MapFS{"index.html": {Data: []byte("<!doctype html>home")}, "assets/a.js": {Data: []byte("run()")}, "manifest.webmanifest": {Data: []byte("{}")}}
	server := httptest.NewServer(nil)
	t.Cleanup(server.Close)
	service := request.NewService(requests, agents, request.DefaultLimits(), time.Now)
	courier, err := push.NewCourier(t.Context(), database, "https://site.test", time.Now)
	if err != nil {
		t.Fatal(err)
	}
	announcer := request.NewAnnouncer(requests, store.Mailbox{Store: database}, courier, request.DefaultLimits(), time.Now, time.UTC)
	server.Config.Handler = NewServer(Config{Version: "1.2.3", SiteURL: "https://site.test"}, accounts, service, request.NewOrganizer(requests, store.Shelves{Store: database}), announcer, database.Ping, screens).Handler()
	return &site{t: t, url: server.URL, engine: request.NewEngine(requests, agents, repository, demo.Rules(), "https://site.test", time.Now, 0)}
}

func (s *site) visit() *visitor {
	jar, _ := cookiejar.New(nil)
	return &visitor{site: s, client: &http.Client{Jar: jar}}
}

func (s *site) admin() *visitor {
	v := s.visit()
	if status, body := v.call("POST", "/api/session", credentials{"admin", adminPassword}); status != http.StatusOK {
		s.t.Fatalf("sign in answered %d %s", status, body)
	}
	return v
}

func (s *site) invited(login string) *visitor {
	_, body := s.admin().call("POST", "/api/invites", map[string]string{"name": "Grace Miller"})
	var made struct{ Link string }
	_ = json.Unmarshal([]byte(body), &made)
	token := strings.TrimPrefix(made.Link, "https://site.test/invite/")
	v := s.visit()
	if status, body := v.call("POST", "/api/invites/"+token, credentials{login, "user-password"}); status != http.StatusOK {
		s.t.Fatalf("invite answered %d %s", status, body)
	}
	return v
}

func (v *visitor) call(method, path string, body any) (int, string) {
	v.site.t.Helper()
	raw, _ := json.Marshal(body)
	r, _ := http.NewRequest(method, v.site.url+path, bytes.NewReader(raw))
	response, err := v.client.Do(r)
	if err != nil {
		v.site.t.Fatal(err)
	}
	defer response.Body.Close()
	answered, _ := io.ReadAll(response.Body)
	return response.StatusCode, string(answered)
}

func (v *visitor) page(path string) requestPage {
	v.site.t.Helper()
	status, body := v.call("GET", path, nil)
	var page requestPage
	if err := json.Unmarshal([]byte(body), &page); err != nil || status != http.StatusOK {
		v.site.t.Fatalf("%s answered %d %s", path, status, body)
	}
	return page
}

func (v *visitor) wait(path string, status request.Status, ready func(requestPage) bool) requestPage {
	v.site.t.Helper()
	for range 20 {
		v.site.engine.Tick(context.Background())
		if page := v.page(path); page.Status == status && ready(page) {
			return page
		}
	}
	v.site.t.Fatalf("never reached %s, last page %+v", status, v.page(path))
	return requestPage{}
}

func waiting(page requestPage) bool { return page.Waiting }

func always(requestPage) bool { return true }

func TestARequestTravelsFromTheFirstSentenceToLive(t *testing.T) {
	s := openSite(t)
	user := s.invited("grace")
	if status, body := user.call("POST", "/api/requests", request.Said{Text: "Hide the cancelled ones"}); status != http.StatusOK || body != "{\"id\":1}\n" {
		t.Fatalf("open answered %d %s", status, body)
	}
	const path = "/api/requests/1"
	user.wait(path, request.Asking, waiting)
	user.call("POST", path+"/messages", request.Said{Text: "No"})
	user.wait(path, request.Asking, waiting)
	user.call("POST", path+"/messages", request.Said{Text: "No problem"})
	user.wait(path, request.Summary, always)
	if status, body := user.call("POST", path+"/approve", nil); status != http.StatusOK {
		t.Fatalf("approve answered %d %s", status, body)
	}
	page := user.wait(path, request.Result, always)
	var outcome request.Outcome
	if err := json.Unmarshal(page.Messages[len(page.Messages)-1].Payload, &outcome); err != nil {
		t.Fatal(err)
	}
	if status, picture := user.call("GET", path+"/screenshots/"+outcome.Screenshots[0].FileID, nil); status != http.StatusOK || !strings.HasPrefix(picture, "\x89PNG") {
		t.Errorf("the screenshot answered %d", status)
	}
	if status, _ := user.call("GET", path+"/screenshots/change.patch", nil); status != http.StatusNotFound {
		t.Errorf("a file that is not a screenshot answered %d", status)
	}
	user.call("POST", path+"/accept", nil)
	live := user.wait(path, request.Live, always)
	if live.PRURL != "" || live.CostCents != 0 {
		t.Errorf("a user sees technical details %+v", live.requestCard)
	}
	if seen := s.admin().page(path); seen.PRURL == "" || seen.CostCents == 0 || seen.Owner != "Grace Miller" {
		t.Errorf("the admin misses details %+v", seen.requestCard)
	}
}

func TestARequestIsHiddenFromOtherUsers(t *testing.T) {
	s := openSite(t)
	s.invited("grace").call("POST", "/api/requests", request.Said{Text: "Secret request"})
	other := s.invited("henry")
	for _, call := range [][2]string{
		{"GET", ""}, {"POST", "/messages"}, {"POST", "/approve"}, {"POST", "/accept"}, {"POST", "/retry"}, {"POST", "/cancel"}, {"GET", "/screenshots/x"}, {"GET", "/pictures/x"}, {"GET", "/steps"}, {"POST", "/verdict"}, {"PUT", "/place"},
	} {
		if status, body := other.call(call[0], "/api/requests/1"+call[1], request.Said{Text: "x"}); status != http.StatusNotFound {
			t.Errorf("%s %s answered %d %s", call[0], call[1], status, body)
		}
	}
	if _, body := other.call("GET", "/api/requests", nil); body != "[]\n" {
		t.Errorf("list %s", body)
	}
}

func TestNothingIsServedWithoutSigningIn(t *testing.T) {
	stranger := openSite(t).visit()
	for _, call := range [][2]string{
		{"GET", "/api/session"}, {"GET", "/api/requests"}, {"POST", "/api/requests"}, {"GET", "/api/requests/1"}, {"POST", "/api/requests/1/approve"},
		{"GET", "/api/metrics"}, {"GET", "/api/users"}, {"POST", "/api/users/1/disabled"}, {"POST", "/api/invites"}, {"GET", "/api/requests/1/screenshots/x"},
		{"PUT", "/api/requests/1/place"}, {"GET", "/api/folders"}, {"POST", "/api/folders"}, {"PUT", "/api/folders/1"}, {"DELETE", "/api/folders/1"},
		{"POST", "/api/pictures"}, {"GET", "/api/requests/1/pictures/x"}, {"GET", "/api/news"}, {"GET", "/api/notices"}, {"PUT", "/api/notices"}, {"POST", "/api/devices"}, {"DELETE", "/api/devices"},
	} {
		if status, _ := stranger.call(call[0], call[1], nil); status != http.StatusUnauthorized {
			t.Errorf("%s %s answered %d", call[0], call[1], status)
		}
	}
}

func TestOnlyTheAdminManagesUsersAndSeesMetrics(t *testing.T) {
	s := openSite(t)
	user, admin := s.invited("grace"), s.admin()
	if status, _ := user.call("GET", "/api/metrics", nil); status != http.StatusNotFound {
		t.Errorf("metrics answered %d to a user", status)
	}
	for _, call := range [][2]string{{"GET", "/api/users"}, {"POST", "/api/invites"}, {"POST", "/api/users/1/disabled"}} {
		if status, _ := user.call(call[0], call[1], map[string]any{"name": "x", "disabled": true}); status != http.StatusForbidden {
			t.Errorf("%s %s answered %d to a user", call[0], call[1], status)
		}
	}
	if status, body := admin.call("GET", "/api/metrics", nil); status != http.StatusOK || !strings.Contains(body, `"monthLimitCents":18000`) {
		t.Errorf("metrics answered %d %s", status, body)
	}
	if status, body := admin.call("GET", "/api/users", nil); status != http.StatusOK || strings.Contains(body, "assword") {
		t.Errorf("users answered %d %s", status, body)
	}
	if status, _ := admin.call("POST", "/api/users/2/disabled", map[string]bool{"disabled": true}); status != http.StatusNoContent {
		t.Errorf("disabling answered %d", status)
	}
	if status, _ := user.call("GET", "/api/session", nil); status != http.StatusUnauthorized {
		t.Errorf("a disabled user is still signed in: %d", status)
	}
}

func TestSignInCookieIsClosedToScriptsAndSignOutEndsIt(t *testing.T) {
	s := openSite(t)
	raw, _ := json.Marshal(credentials{"admin", adminPassword})
	response, err := http.Post(s.url+"/api/session", "application/json", bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	cookie := response.Cookies()[0]
	if !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode {
		t.Errorf("cookie %+v", cookie)
	}
	admin := s.admin()
	if status, _ := admin.call("DELETE", "/api/session", nil); status != http.StatusNoContent {
		t.Errorf("sign out answered %d", status)
	}
	if status, _ := admin.call("GET", "/api/session", nil); status != http.StatusUnauthorized {
		t.Errorf("still signed in: %d", status)
	}
}

func TestACallFromAnotherSiteIsRefused(t *testing.T) {
	s := openSite(t)
	r, _ := http.NewRequest("POST", s.url+"/api/session", strings.NewReader("{}"))
	r.Header.Set("Sec-Fetch-Site", "cross-site")
	response, err := http.DefaultClient.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusForbidden {
		t.Errorf("answered %d", response.StatusCode)
	}
}

func TestWrongPasswordsLockTheAccountForThatAddress(t *testing.T) {
	v := openSite(t).visit()
	for range 5 {
		if status, _ := v.call("POST", "/api/session", credentials{"admin", "wrong"}); status != http.StatusForbidden {
			t.Fatalf("answered %d", status)
		}
	}
	if status, body := v.call("POST", "/api/session", credentials{"admin", adminPassword}); status != http.StatusTooManyRequests || !strings.Contains(body, "15 minutes") {
		t.Errorf("answered %d %s", status, body)
	}
}

func TestScreensHealthAndVersion(t *testing.T) {
	v := openSite(t).visit()
	for path, want := range map[string]struct {
		status int
		body   string
	}{
		"/":                  {200, "home"},
		"/requests/7":        {200, "home"},
		"/assets/a.js":       {200, "run()"},
		"/assets/old.js":     {404, ""},
		"/version.json":      {200, `"version":"1.2.3"`},
		"/_monitoring/live":  {200, "OK"},
		"/_monitoring/ready": {200, "OK"},
		"/api/unknown":       {404, ""},
	} {
		if status, body := v.call("GET", path, nil); status != want.status || !strings.Contains(body, want.body) {
			t.Errorf("%s answered %d %s", path, status, body)
		}
	}
}

func TestAUserSortsRequestsIntoFoldersAndTheArchive(t *testing.T) {
	s := openSite(t)
	user := s.invited("grace")
	user.call("POST", "/api/requests", request.Said{Text: "Hide the cancelled ones"})
	if status, body := user.call("POST", "/api/folders", named{"Orders"}); status != http.StatusOK || body != "{\"id\":1,\"name\":\"Orders\"}\n" {
		t.Fatalf("adding answered %d %s", status, body)
	}
	if status, _ := user.call("POST", "/api/folders", named{"Orders"}); status != http.StatusConflict {
		t.Errorf("the same name answered %d", status)
	}
	if status, body := user.call("PUT", "/api/requests/1/place", request.Place{FolderID: 1, Archived: true}); status != http.StatusNoContent {
		t.Fatalf("moving answered %d %s", status, body)
	}
	if page := user.page("/api/requests/1"); page.FolderID != 1 || !page.Archived {
		t.Errorf("page %+v", page.requestCard)
	}
	if _, body := user.call("GET", "/api/requests", nil); !strings.Contains(body, `"folderId":1,"archived":true`) {
		t.Errorf("list %s", body)
	}
	if page := s.admin().page("/api/requests/1"); page.Archived {
		t.Error("archived for the admin too")
	}
	if status, _ := user.call("PUT", "/api/requests/1/place", request.Place{FolderID: 9}); status != http.StatusNotFound {
		t.Errorf("an unknown folder answered %d", status)
	}
	if status, _ := user.call("DELETE", "/api/folders/1", nil); status != http.StatusNoContent {
		t.Errorf("removing answered %d", status)
	}
}

func TestOnlyTheAdminSeesWhyAPullRequestIsNotOpened(t *testing.T) {
	stuck := &request.Request{Status: request.Review, StopReason: "GitHub answered 422"}
	if card := cardOf(stuck, request.Place{}, account.User{Admin: true}); card.PublishProblem != "GitHub answered 422" {
		t.Errorf("the admin does not see the reason: %+v", card)
	}
	if card := cardOf(stuck, request.Place{}, account.User{}); card.PublishProblem != "" || card.StopReason != "" {
		t.Errorf("the owner sees a technical reason: %+v", card)
	}
}

func (v *visitor) upload(name string, content []byte) (int, string) {
	v.site.t.Helper()
	response, err := v.client.Post(v.site.url+"/api/pictures?name="+url.QueryEscape(name), "application/octet-stream", bytes.NewReader(content))
	if err != nil {
		v.site.t.Fatal(err)
	}
	defer response.Body.Close()
	var made struct{ ID string }
	_ = json.NewDecoder(response.Body).Decode(&made)
	return response.StatusCode, made.ID
}

func TestAPhotoIsSeenOnlyInItsRequest(t *testing.T) {
	s := openSite(t)
	user := s.invited("grace")
	photo := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 100<<10)...)
	status, id := user.upload("screen.png", photo)
	if status != http.StatusOK || id == "" {
		t.Fatalf("answered %d %q", status, id)
	}
	if status, _ := user.upload("picture.svg", []byte("<svg onload=alert(1)>")); status != http.StatusBadRequest {
		t.Errorf("a script answered %d", status)
	}
	if status, _ := user.upload("screen.png", make([]byte, request.MaxAttachmentBytes+1)); status != http.StatusRequestEntityTooLarge {
		t.Errorf("a huge file answered %d", status)
	}
	user.call("POST", "/api/requests", request.Said{Text: "This screen", Pictures: []string{id}})
	user.call("POST", "/api/requests", request.Said{Text: "Another request"})
	if status, body := user.call("GET", "/api/requests/1/pictures/"+id, nil); status != http.StatusOK || body != string(photo) {
		t.Errorf("the photo answered %d", status)
	}
	if status, _ := user.call("GET", "/api/requests/2/pictures/"+id, nil); status != http.StatusNotFound {
		t.Errorf("another request shows the photo: %d", status)
	}
	if status, _ := user.call("POST", "/api/requests", request.Said{Text: "Again", Pictures: []string{id}}); status != http.StatusNotFound {
		t.Errorf("a used photo was taken again: %d", status)
	}
}

func TestAFileIsHandedOverAndNeverOpenedAsAPage(t *testing.T) {
	s := openSite(t)
	user := s.invited("grace")
	page := "<script>alert(1)</script>Price list"
	status, id := user.upload("Price list.html", []byte(page))
	if status != http.StatusOK {
		t.Fatalf("answered %d", status)
	}
	user.call("POST", "/api/requests", request.Said{Text: "This list", Documents: []request.Document{{ID: id, Name: "Price list.html"}}})
	response, err := user.client.Get(s.url + "/api/requests/1/pictures/" + id)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if kind := response.Header.Get("Content-Type"); kind != "text/plain; charset=utf-8" {
		t.Errorf("served as %s", kind)
	}
	if way := response.Header.Get("Content-Disposition"); way != `attachment; filename="Price list.html"` {
		t.Errorf("handed over as %s", way)
	}
	if _, body := user.call("GET", "/api/requests/1", nil); !strings.Contains(body, `"name":"Price list.html"`) {
		t.Errorf("the message does not name its file: %s", body)
	}
}

func TestARequestOpenedInAFolderGoesIntoIt(t *testing.T) {
	user := openSite(t).invited("grace")
	user.call("POST", "/api/folders", named{"Orders"})
	user.call("POST", "/api/requests", map[string]any{"text": "Filter", "folderId": 1})
	if page := user.page("/api/requests/1"); page.FolderID != 1 {
		t.Errorf("folder %d", page.FolderID)
	}
}

func TestAUserChoosesNotificationsAndRegistersOnlyARealDevice(t *testing.T) {
	user := openSite(t).invited("grace")
	_, body := user.call("GET", "/api/notices", nil)
	var page noticePage
	if err := json.Unmarshal([]byte(body), &page); err != nil || page.PublicKey == "" || len(page.Choices) != 7 || !page.Choices[0].On {
		t.Fatalf("answered %s", body)
	}
	if status, _ := user.call("PUT", "/api/notices", request.Choice{Kind: request.NoticeQuestion}); status != http.StatusNoContent {
		t.Errorf("choosing answered %d", status)
	}
	if _, body := user.call("GET", "/api/notices", nil); !strings.Contains(body, `{"kind":"question","on":false}`) {
		t.Errorf("the choice is lost: %s", body)
	}
	if status, _ := user.call("PUT", "/api/notices", request.Choice{Kind: request.NoticeSpend, On: true}); status != http.StatusNotFound {
		t.Errorf("a user chose an admin notification: %d", status)
	}
	if status, _ := user.call("POST", "/api/devices", request.Device{Endpoint: "https://10.0.0.1/x"}); status != http.StatusBadRequest {
		t.Errorf("an unknown address answered %d", status)
	}
}

func TestTheManifestIsServedAsOne(t *testing.T) {
	response, err := http.Get(openSite(t).url + "/manifest.webmanifest")
	if err != nil {
		t.Fatal(err)
	}
	response.Body.Close()
	if kind := response.Header.Get("Content-Type"); kind != "application/manifest+json" {
		t.Errorf("served as %q", kind)
	}
}
