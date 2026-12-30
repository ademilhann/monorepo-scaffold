package database

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	maxConnections = 3
	createSchema   = "do $$ begin if to_regnamespace('" + Schema + "') is null then create schema " + Schema + "; end if; end $$;\n"
)

var placeholder = regexp.MustCompile(`\$(\d+)`)

type runner interface {
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

type Session struct {
	Kind   Kind
	runner runner
}

type DB struct {
	Session
	pool *sql.DB
}

func Open(address string) (*DB, error) {
	kind, err := kindOf(address)
	if err != nil {
		return nil, err
	}
	pool, err := connect(kind, address)
	if err != nil {
		return nil, err
	}
	pool.SetMaxOpenConns(maxConnections)
	return &DB{Session: Session{Kind: kind, runner: pool}, pool: pool}, nil
}

func (d *DB) Close() error {
	return d.pool.Close()
}

func (d *DB) Ping(ctx context.Context) error {
	return d.pool.PingContext(ctx)
}

func (d *DB) Prepare(ctx context.Context, schemas map[Kind]string) error {
	if d.Kind == Postgres {
		_, err := d.pool.ExecContext(ctx, createSchema+schemas[Postgres])
		return err
	}
	for _, statement := range strings.Split(schemas[d.Kind], ";\n") {
		if strings.TrimSpace(statement) == "" {
			continue
		}
		if _, err := d.pool.ExecContext(ctx, statement); err != nil && !isKnownColumn(err) {
			return fmt.Errorf("%s: %w", strings.SplitN(statement, "\n", 2)[0], err)
		}
	}
	return nil
}

func (d *DB) Transact(ctx context.Context, work func(Session) error) error {
	tx, err := d.pool.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := work(Session{Kind: d.Kind, runner: tx}); err != nil {
		return err
	}
	return tx.Commit()
}

func (s Session) Query(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	query, args = s.bind(query, args)
	return s.runner.QueryContext(ctx, query, args...)
}

func (s Session) QueryRow(ctx context.Context, query string, args ...any) *sql.Row {
	query, args = s.bind(query, args)
	return s.runner.QueryRowContext(ctx, query, args...)
}

func (s Session) Exec(ctx context.Context, query string, args ...any) (int64, error) {
	query, args = s.bind(query, args)
	result, err := s.runner.ExecContext(ctx, query, args...)
	if err != nil {
		return 0, err
	}
	return result.RowsAffected()
}

func (s Session) Insert(ctx context.Context, statement string, args ...any) (int64, error) {
	if s.Kind != MySQL {
		var id int64
		err := s.QueryRow(ctx, statement+" returning id", args...).Scan(&id)
		return id, err
	}
	statement, args = s.bind(statement, args)
	result, err := s.runner.ExecContext(ctx, statement, args...)
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

func (s Session) bind(query string, args []any) (string, []any) {
	args = inUTC(args)
	if s.Kind == Postgres {
		return query, args
	}
	var ordered []any
	query = placeholder.ReplaceAllStringFunc(query, func(found string) string {
		number, _ := strconv.Atoi(found[1:])
		ordered = append(ordered, args[number-1])
		return "?"
	})
	return query, ordered
}

func inUTC(args []any) []any {
	bound := make([]any, len(args))
	for i, arg := range args {
		switch value := arg.(type) {
		case time.Time:
			bound[i] = stored(value)
		case *time.Time:
			if value != nil {
				bound[i] = stored(*value)
			}
		default:
			bound[i] = arg
		}
	}
	return bound
}

func stored(moment time.Time) time.Time {
	return moment.UTC().Truncate(time.Microsecond)
}

func List(first int, count int) string {
	places := make([]string, count)
	for i := range places {
		places[i] = "$" + strconv.Itoa(first+i)
	}
	return "(" + strings.Join(places, ", ") + ")"
}

func Collect[T any](rows *sql.Rows, err error, scan func(func(...any) error) (T, error)) ([]T, error) {
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	found := []T{}
	for rows.Next() {
		one, err := scan(rows.Scan)
		if err != nil {
			return nil, err
		}
		found = append(found, one)
	}
	return found, rows.Err()
}

func IsMissing(err error) bool {
	return errors.Is(err, sql.ErrNoRows)
}
