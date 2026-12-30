package store

import (
	"context"
	"time"

	"sf-requests/internal/database"
	"sf-requests/internal/request"
)

type Mailbox struct {
	*Store
}

func (s Mailbox) Recipients(ctx context.Context) ([]request.Recipient, error) {
	rows, err := s.db.Query(ctx, `select u.id, u.admin, d.created_at from app_user u join device d on d.user_id = u.id
		where not u.disabled order by u.id, d.created_at`)
	devices, err := database.Collect(rows, err, func(scan func(...any) error) (request.Recipient, error) {
		var recipient request.Recipient
		return recipient, scan(&recipient.UserID, &recipient.Admin, &recipient.Since)
	})
	if err != nil {
		return nil, err
	}
	var recipients []request.Recipient
	for _, device := range devices {
		if len(recipients) > 0 && recipients[len(recipients)-1].UserID == device.UserID {
			continue
		}
		if device.Choices, err = s.Choices(ctx, device.UserID); err != nil {
			return nil, err
		}
		recipients = append(recipients, device)
	}
	return recipients, nil
}

func (s Mailbox) Claim(ctx context.Context, userID int64, notice request.Notice) (bool, error) {
	_, err := s.db.Exec(ctx, `insert into notice (user_id, request_id, kind, moment, reminder) values ($1, $2, $3, $4, $5)`,
		userID, notice.RequestID, notice.Kind, notice.Moment, notice.Reminder)
	if database.IsTaken(err) {
		return false, nil
	}
	return err == nil, err
}

func (s Mailbox) Devices(ctx context.Context, userID int64) ([]request.Device, error) {
	rows, err := s.db.Query(ctx, `select endpoint, "key", secret from device where user_id = $1 order by created_at`, userID)
	return database.Collect(rows, err, func(scan func(...any) error) (request.Device, error) {
		var device request.Device
		return device, scan(&device.Endpoint, &device.Key, &device.Secret)
	})
}

func (s Mailbox) AddDevice(ctx context.Context, userID int64, device request.Device) error {
	return s.db.Transact(ctx, func(tx database.Session) error {
		if _, err := tx.Exec(ctx, `delete from device where endpoint = $1 and user_id <> $2`, device.Endpoint, userID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `insert into device (endpoint, user_id, "key", secret, created_at) values ($1, $2, $3, $4, $5)`+
			tx.Kind.Upsert("endpoint", `"key"`, "secret"), device.Endpoint, userID, device.Key, device.Secret, time.Now())
		return err
	})
}

func (s Mailbox) RemoveDevice(ctx context.Context, endpoint string) error {
	_, err := s.db.Exec(ctx, `delete from device where endpoint = $1`, endpoint)
	return err
}

func (s Mailbox) Choices(ctx context.Context, userID int64) (map[request.NoticeKind]bool, error) {
	choices := map[request.NoticeKind]bool{}
	rows, err := s.db.Query(ctx, `select kind, wanted from notice_choice where user_id = $1`, userID)
	_, err = database.Collect(rows, err, func(scan func(...any) error) (request.Choice, error) {
		var choice request.Choice
		err := scan(&choice.Kind, &choice.On)
		choices[choice.Kind] = choice.On
		return choice, err
	})
	return choices, err
}

func (s Mailbox) Choose(ctx context.Context, userID int64, choice request.Choice) error {
	_, err := s.db.Exec(ctx, `insert into notice_choice (user_id, kind, wanted) values ($1, $2, $3)`+
		s.db.Kind.Upsert("user_id, kind", "wanted"), userID, choice.Kind, choice.On)
	return err
}

func (s *Store) SecretKey(ctx context.Context, name string) (string, error) {
	var value string
	err := s.db.QueryRow(ctx, `select value from secret_key where name = $1`, name).Scan(&value)
	if database.IsMissing(err) {
		return "", nil
	}
	return value, err
}

func (s *Store) SaveSecretKey(ctx context.Context, name, value string) error {
	_, err := s.db.Exec(ctx, `insert into secret_key (name, value) values ($1, $2)`, name, value)
	return err
}
