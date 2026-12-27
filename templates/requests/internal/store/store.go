package store

import (
	"context"
	_ "embed"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	schemaName      = "request_portal"
	maxConnections  = 3
	uniqueViolation = "23505"

	createSchema = "do $$ begin if to_regnamespace('" + schemaName + "') is null then create schema " + schemaName + "; end if; end $$;\n"
)

//go:embed schema.sql
var schema string

type Store struct {
	pool *pgxpool.Pool
}

func Open(ctx context.Context, url string) (*Store, error) {
	config, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, errors.New("the database address is not valid")
	}
	config.MaxConns = maxConnections
	config.ConnConfig.RuntimeParams["search_path"] = schemaName
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		return nil, err
	}
	if _, err := pool.Exec(ctx, createSchema+schema); err != nil {
		pool.Close()
		return nil, fmt.Errorf("could not prepare the tables: %w", err)
	}
	return &Store{pool: pool}, nil
}

func (s *Store) Close() {
	s.pool.Close()
}

func (s *Store) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}

func (s *Store) AgentSetup(ctx context.Context, name string) (remoteID, fingerprint string, err error) {
	err = s.pool.QueryRow(ctx, `select remote_id, fingerprint from agent_setup where name = $1`, name).Scan(&remoteID, &fingerprint)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", nil
	}
	return remoteID, fingerprint, err
}

func (s *Store) SaveAgentSetup(ctx context.Context, name, remoteID, fingerprint string) error {
	_, err := s.pool.Exec(ctx, `insert into agent_setup (name, remote_id, fingerprint) values ($1, $2, $3)
		on conflict (name) do update set remote_id = excluded.remote_id, fingerprint = excluded.fingerprint`, name, remoteID, fingerprint)
	return err
}

func isTaken(err error) bool {
	var problem *pgconn.PgError
	return errors.As(err, &problem) && problem.Code == uniqueViolation
}
