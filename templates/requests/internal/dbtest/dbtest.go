package dbtest

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
)

const addressVariable = "TEST_DATABASE_URL"

func FreshDatabase(t *testing.T) string {
	t.Helper()
	server := os.Getenv(addressVariable)
	if server == "" {
		t.Fatal(addressVariable + " is empty, run the tests with make test")
	}
	name := fmt.Sprintf("request_portal_test_%d", time.Now().UnixNano())
	run(t, server, "create database "+name)
	t.Cleanup(func() { run(t, server, "drop database "+name+" with (force)") })
	address, err := url.Parse(server)
	if err != nil {
		t.Fatal(err)
	}
	address.Path = "/" + name
	return address.String()
}

func run(t *testing.T, address, statement string) {
	t.Helper()
	ctx := context.Background()
	connection, err := pgx.Connect(ctx, address)
	if err != nil {
		t.Fatal(err)
	}
	defer connection.Close(ctx)
	if _, err := connection.Exec(ctx, statement); err != nil {
		t.Fatal(err)
	}
}
