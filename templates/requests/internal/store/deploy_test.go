package store

import (
	"net/url"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"sf-requests/internal/dbtest"
)

const (
	productTables = `create schema core; create table core.customer (id int); create table public.leftover (id int)`
	newUser       = `do $$ begin create role request_portal login password 'x'; exception when duplicate_object then null; end $$`
)

func TestTheDeployScriptOpensOnlyItsOwnSchema(t *testing.T) {
	address := dbtest.FreshDatabase(t)
	if !strings.HasPrefix(address, "postgres") {
		t.Skip("the deploy script is for Postgres")
	}
	setUp, err := os.ReadFile("../../deploy/database.sql")
	if err != nil {
		t.Fatal(err)
	}
	admin, err := pgx.Connect(t.Context(), address)
	if err != nil {
		t.Fatal(err)
	}
	defer admin.Close(t.Context())
	for _, statement := range []string{newUser, productTables, string(setUp), string(setUp)} {
		if _, err := admin.Exec(t.Context(), statement); err != nil {
			t.Fatal(err)
		}
	}

	own, err := url.Parse(address)
	if err != nil {
		t.Fatal(err)
	}
	own.User = url.UserPassword("request_portal", "x")
	s, err := Open(t.Context(), own.String())
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if _, err := s.db.Exec(t.Context(), `select * from core.customer`); err == nil || !strings.Contains(err.Error(), "permission denied") {
		t.Errorf("reading a table of the product answered %v", err)
	}

	if _, err := admin.Exec(t.Context(), `grant usage on schema core to public; grant select on core.customer to public`); err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Exec(t.Context(), string(setUp)); err == nil || !strings.Contains(err.Error(), "core.customer") {
		t.Errorf("a readable table of the product did not stop the script: %v", err)
	}
}
