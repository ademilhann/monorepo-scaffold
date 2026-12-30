package store

import (
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"sf-ai/internal/request"
)

func databaseAddress(t *testing.T) string {
	t.Helper()
	if address := os.Getenv("TEST_DATABASE_URL"); address != "" {
		return address
	}
	return "sqlite:" + filepath.Join(t.TempDir(), "chat.db")
}

func opened(t *testing.T, address string) *Database {
	t.Helper()
	database, err := Open(t.Context(), address)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	return database
}

func TestAConversationOutlivesARestart(t *testing.T) {
	address := databaseAddress(t)
	one, other := strconv.FormatInt(time.Now().UnixNano(), 10), "nobody-wrote-here"
	said := []request.Message{{Role: request.Person, Text: "Grüße 👋"}, {Role: request.Assistant, Text: "Hello"}}
	if err := opened(t, address).Append(t.Context(), one, said...); err != nil {
		t.Fatal(err)
	}
	again := opened(t, address)
	kept, err := again.Messages(t.Context(), one)
	if err != nil || len(kept) != 2 || kept[0] != said[0] || kept[1] != said[1] {
		t.Errorf("got %+v, %v", kept, err)
	}
	if empty, err := again.Messages(t.Context(), other); err != nil || len(empty) != 0 {
		t.Errorf("got %+v, %v", empty, err)
	}
}

func TestTheAddressPicksTheDatabase(t *testing.T) {
	for address, want := range map[string][2]string{
		"postgres://u:p@host/shop":              {"pgx", "postgres://u:p@host/shop"},
		"mysql://u:p%40w@host/shop":             {"mysql", "u:p@w@tcp(host:3306)/shop"},
		"mariadb://u:p@host:3307/shop?tls=true": {"mysql", "u:p@tcp(host:3307)/shop?tls=true"},
		"sqlite:chat.db":                        {"sqlite", "file:chat.db" + sqliteOptions},
		"sqlite:///data/chat.db":                {"sqlite", "file:/data/chat.db" + sqliteOptions},
	} {
		if found, err := engineFor(address); err != nil || found.driver != want[0] || found.source != want[1] {
			t.Errorf("%s: got %s %s, %v", address, found.driver, found.source, err)
		}
	}
	if _, err := Open(t.Context(), "mongodb://host/shop"); !errors.Is(err, ErrAddress) {
		t.Errorf("got %v", err)
	}
}
