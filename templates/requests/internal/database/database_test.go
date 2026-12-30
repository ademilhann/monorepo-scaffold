package database

import (
	"context"
	"errors"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func TestTheAddressPicksTheDatabase(t *testing.T) {
	for address, want := range map[string]Kind{"postgres://h/d": Postgres, "postgresql://h/d": Postgres, "mysql://h/d": MySQL, "mariadb://h/d": MySQL, "sqlite:a.db": SQLite} {
		if kind, err := kindOf(address); err != nil || kind != want {
			t.Errorf("%s: got %q, %v", address, kind, err)
		}
	}
	if _, err := Open("mongodb://h/d"); !errors.Is(err, ErrAddress) {
		t.Errorf("got %v", err)
	}
}

func TestPlaceholdersFollowTheirNumbers(t *testing.T) {
	summer := time.Date(2026, 7, 1, 12, 0, 0, 1500, time.FixedZone("CEST", 7200))
	const query = `select 1 where a = $2 and b = $1 and c = $2`
	numbered, _ := Session{Kind: Postgres}.bind(query, []any{1, 2})
	plain, args := Session{Kind: MySQL}.bind(query, []any{"b", summer})
	if numbered != query || plain != `select 1 where a = ? and b = ? and c = ?` {
		t.Errorf("got %s and %s", numbered, plain)
	}
	moment := time.Date(2026, 7, 1, 10, 0, 0, 1000, time.UTC)
	if !reflect.DeepEqual(args, []any{moment, "b", moment}) {
		t.Errorf("bound %v", args)
	}
}

func TestAColumnThatIsThereAlreadyIsNoProblem(t *testing.T) {
	db, err := Open("sqlite:" + filepath.Join(t.TempDir(), "one.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	schema := map[Kind]string{SQLite: "create table if not exists one (id integer);\n\nalter table one add column name text;\n"}
	for range 2 {
		if err := db.Prepare(t.Context(), schema); err != nil {
			t.Fatal(err)
		}
	}
	if err := db.Prepare(t.Context(), map[Kind]string{SQLite: "create nonsense;\n"}); err == nil {
		t.Error("a broken schema was accepted")
	}
}

func TestNothingFoundIsAnEmptyListAndNotNull(t *testing.T) {
	db, err := Open("sqlite:" + filepath.Join(t.TempDir(), "empty.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	rows, err := db.Query(context.Background(), "select 1 where 1 = 0")
	found, err := Collect(rows, err, func(scan func(...any) error) (int, error) {
		var one int
		return one, scan(&one)
	})
	if err != nil || found == nil || len(found) != 0 {
		t.Fatalf("got %#v, %v", found, err)
	}
}
