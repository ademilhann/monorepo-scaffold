package app

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"sf-api/internal/cs/setting"
)

func get(t *testing.T, path string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	handler := Handler(setting.Settings{Version: "1.2.3", CorsOrigin: "*"})
	handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
	return recorder
}

func TestTheEndpointsAnswer(t *testing.T) {
	cases := []struct {
		path   string
		status int
		body   string
	}{
		{"/_monitoring/ready", http.StatusOK, "OK"},
		{"/api/v1/greetings", http.StatusOK, `{"message":"Hello World"}`},
		{"/api/v1/greetings?name=Ada", http.StatusOK, `{"message":"Hello Ada"}`},
		{"/api/v1/greetings?name=" + strings.Repeat("a", 51), http.StatusBadRequest, `{"code":"greeting.name-too-long"}`},
		{"/bff/v1/home", http.StatusOK, `{"greeting":"Hello World","version":"1.2.3"}`},
	}
	for _, c := range cases {
		response := get(t, c.path)
		if response.Code != c.status || strings.TrimSpace(response.Body.String()) != c.body {
			t.Errorf("%s: got %d %s", c.path, response.Code, response.Body)
		}
	}
}

func TestTheConfiguredOriginMayRead(t *testing.T) {
	if got := get(t, "/api/v1/greetings").Header().Get("Access-Control-Allow-Origin"); got != "*" {
		t.Errorf("got %q", got)
	}
}
