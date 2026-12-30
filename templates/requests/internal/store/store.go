package store

import (
	"context"
	_ "embed"
	"errors"
	"fmt"

	"sf-requests/internal/database"
)

var (
	//go:embed schema/postgres.sql
	postgresSchema string
	//go:embed schema/mysql.sql
	mysqlSchema string
	//go:embed schema/sqlite.sql
	sqliteSchema string
)

type Store struct {
	db *database.DB
}

func Open(ctx context.Context, address string) (*Store, error) {
	db, err := database.Open(address)
	if err != nil {
		return nil, err
	}
	if err := db.Prepare(ctx, map[database.Kind]string{
		database.Postgres: postgresSchema, database.MySQL: mysqlSchema, database.SQLite: sqliteSchema,
	}); err != nil {
		return nil, errors.Join(fmt.Errorf("could not prepare the tables: %w", err), db.Close())
	}
	return &Store{db: db}, nil
}

func (s *Store) Close() error {
	return s.db.Close()
}

func (s *Store) Ping(ctx context.Context) error {
	return s.db.Ping(ctx)
}

func (s *Store) AgentSetup(ctx context.Context, name string) (remoteID, fingerprint string, err error) {
	err = s.db.QueryRow(ctx, `select remote_id, fingerprint from agent_setup where name = $1`, name).Scan(&remoteID, &fingerprint)
	if database.IsMissing(err) {
		return "", "", nil
	}
	return remoteID, fingerprint, err
}

func (s *Store) SaveAgentSetup(ctx context.Context, name, remoteID, fingerprint string) error {
	_, err := s.db.Exec(ctx, `insert into agent_setup (name, remote_id, fingerprint) values ($1, $2, $3)`+
		s.db.Kind.Upsert("name", "remote_id", "fingerprint"), name, remoteID, fingerprint)
	return err
}
