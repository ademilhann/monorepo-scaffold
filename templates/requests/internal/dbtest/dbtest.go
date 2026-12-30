package dbtest

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"sf-requests/internal/database"
)

const addressVariable = "TEST_DATABASE_URL"

func FreshDatabase(t *testing.T) string {
	t.Helper()
	server := os.Getenv(addressVariable)
	if server == "" {
		t.Fatal(addressVariable + " is empty, run the tests with make test")
	}
	if strings.HasPrefix(server, string(database.SQLite)) {
		return "sqlite:" + filepath.Join(t.TempDir(), "portal.db")
	}
	name := fmt.Sprintf("request_portal_test_%d", time.Now().UnixNano())
	run(t, server, "create database "+name)
	t.Cleanup(func() { run(t, server, "drop database "+name) })
	address, err := url.Parse(server)
	if err != nil {
		t.Fatal(err)
	}
	address.Path = "/" + name
	return address.String()
}

func run(t *testing.T, address, statement string) {
	t.Helper()
	db, err := database.Open(address)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if db.Kind == database.Postgres && strings.HasPrefix(statement, "drop") {
		statement += " with (force)"
	}
	if _, err := db.Exec(context.Background(), statement); err != nil {
		t.Fatal(err)
	}
}
