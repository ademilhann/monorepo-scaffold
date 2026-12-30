package store

import (
	"context"
	"time"

	"sf-requests/internal/database"
	"sf-requests/internal/request"
)

func (s *Store) Session(ctx context.Context, id string) ([]byte, error) {
	var state string
	err := s.db.QueryRow(ctx, `select state from agent_session where id = $1`, id).Scan(&state)
	if database.IsMissing(err) {
		return nil, request.ErrSessionGone
	}
	return []byte(state), err
}

func (s *Store) SaveSession(ctx context.Context, id string, state []byte) error {
	_, err := s.db.Exec(ctx, `insert into agent_session (id, state, changed_at) values ($1, $2, $3)`+
		s.db.Kind.Upsert("id", "state", "changed_at"), id, string(state), time.Now())
	return err
}
