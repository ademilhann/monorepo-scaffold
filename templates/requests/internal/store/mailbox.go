package store

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"ms-requests/internal/request"
)

type Mailbox struct {
	*Store
}

func (s Mailbox) Recipients(ctx context.Context) ([]request.Recipient, error) {
	rows, err := s.pool.Query(ctx, `select u.id, u.admin, min(d.created_at),
		(select coalesce(jsonb_object_agg(c.kind, c.wanted), '{}') from notice_choice c where c.user_id = u.id)
		from app_user u join device d on d.user_id = u.id where not u.disabled group by u.id order by u.id`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (request.Recipient, error) {
		var recipient request.Recipient
		err := row.Scan(&recipient.UserID, &recipient.Admin, &recipient.Since, &recipient.Choices)
		return recipient, err
	})
}

func (s Mailbox) Claim(ctx context.Context, userID int64, notice request.Notice) (bool, error) {
	result, err := s.pool.Exec(ctx, `insert into notice (user_id, request_id, kind, moment, reminder) values ($1, $2, $3, $4, $5)
		on conflict do nothing`, userID, notice.RequestID, notice.Kind, notice.Moment, notice.Reminder)
	return err == nil && result.RowsAffected() == 1, err
}

func (s Mailbox) Devices(ctx context.Context, userID int64) ([]request.Device, error) {
	rows, err := s.pool.Query(ctx, `select endpoint, key, secret from device where user_id = $1 order by created_at`, userID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[request.Device])
}

func (s Mailbox) AddDevice(ctx context.Context, userID int64, device request.Device) error {
	_, err := s.pool.Exec(ctx, `insert into device (endpoint, user_id, key, secret) values ($1, $2, $3, $4)
		on conflict (endpoint) do update set key = excluded.key, secret = excluded.secret, user_id = excluded.user_id,
		created_at = case when device.user_id = excluded.user_id then device.created_at else now() end`,
		device.Endpoint, userID, device.Key, device.Secret)
	return err
}

func (s Mailbox) RemoveDevice(ctx context.Context, endpoint string) error {
	_, err := s.pool.Exec(ctx, `delete from device where endpoint = $1`, endpoint)
	return err
}

func (s Mailbox) Choices(ctx context.Context, userID int64) (map[request.NoticeKind]bool, error) {
	var choices map[request.NoticeKind]bool
	err := s.pool.QueryRow(ctx, `select coalesce(jsonb_object_agg(kind, wanted), '{}') from notice_choice where user_id = $1`, userID).Scan(&choices)
	return choices, err
}

func (s Mailbox) Choose(ctx context.Context, userID int64, choice request.Choice) error {
	_, err := s.pool.Exec(ctx, `insert into notice_choice (user_id, kind, wanted) values ($1, $2, $3)
		on conflict (user_id, kind) do update set wanted = excluded.wanted`, userID, choice.Kind, choice.On)
	return err
}

func (s *Store) SecretKey(ctx context.Context, name string) (string, error) {
	var value string
	err := s.pool.QueryRow(ctx, `select value from secret_key where name = $1`, name).Scan(&value)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return value, err
}

func (s *Store) SaveSecretKey(ctx context.Context, name, value string) error {
	_, err := s.pool.Exec(ctx, `insert into secret_key (name, value) values ($1, $2)`, name, value)
	return err
}
