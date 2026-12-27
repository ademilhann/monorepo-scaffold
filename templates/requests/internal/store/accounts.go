package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"ms-requests/internal/account"
)

const userColumns = `u.id, u.login, u.name, u.admin, u.disabled, u.password, u.created_at`

type Accounts struct {
	*Store
}

func scanUser(row pgx.CollectableRow) (account.User, error) {
	var user account.User
	err := row.Scan(&user.ID, &user.Login, &user.Name, &user.Admin, &user.Disabled, &user.Password, &user.CreatedAt)
	return user, err
}

func (s Accounts) oneUser(ctx context.Context, query string, args ...any) (account.User, error) {
	rows, err := s.pool.Query(ctx, query, args...)
	if err != nil {
		return account.User{}, err
	}
	user, err := pgx.CollectExactlyOneRow(rows, scanUser)
	if errors.Is(err, pgx.ErrNoRows) {
		return account.User{}, account.ErrNotFound
	}
	return user, err
}

func (s Accounts) SaveAdmin(ctx context.Context, login, name, password string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var id int64
		err := tx.QueryRow(ctx, `insert into app_user (login, name, admin, password) values ($1, $2, true, $3)
			on conflict (login) do update set name = excluded.name, admin = true, disabled = false, password = excluded.password
			returning id`, login, name, password).Scan(&id)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `delete from sign_in where user_id = $1`, id)
		return err
	})
}

func (s Accounts) UserByLogin(ctx context.Context, login string) (account.User, error) {
	return s.oneUser(ctx, `select `+userColumns+` from app_user u where u.login = $1`, login)
}

func (s Accounts) UserBySignIn(ctx context.Context, tokenHash string, now time.Time) (account.User, error) {
	return s.oneUser(ctx, `select `+userColumns+` from app_user u join sign_in s on s.user_id = u.id
		where s.token_hash = $1 and s.expires_at > $2`, tokenHash, now)
}

func (s Accounts) Users(ctx context.Context) ([]account.User, error) {
	rows, err := s.pool.Query(ctx, `select `+userColumns+` from app_user u order by u.id`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanUser)
}

func (s Accounts) SetDisabled(ctx context.Context, id int64, disabled bool) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		done, err := tx.Exec(ctx, `update app_user set disabled = $2 where id = $1`, id, disabled)
		if err != nil {
			return err
		}
		if done.RowsAffected() == 0 {
			return account.ErrNotFound
		}
		_, err = tx.Exec(ctx, `delete from sign_in where user_id = $1`, id)
		return err
	})
}

func (s Accounts) AddSignIn(ctx context.Context, userID int64, tokenHash string, expires time.Time) error {
	if _, err := s.pool.Exec(ctx, `delete from sign_in where expires_at < now()`); err != nil {
		return err
	}
	_, err := s.pool.Exec(ctx, `insert into sign_in (token_hash, user_id, expires_at) values ($1, $2, $3)`, tokenHash, userID, expires)
	return err
}

func (s Accounts) RemoveSignIn(ctx context.Context, tokenHash string) error {
	_, err := s.pool.Exec(ctx, `delete from sign_in where token_hash = $1`, tokenHash)
	return err
}

func (s Accounts) AddInvite(ctx context.Context, tokenHash, name string, expires time.Time) error {
	_, err := s.pool.Exec(ctx, `insert into invite (token_hash, name, expires_at) values ($1, $2, $3)`, tokenHash, name, expires)
	return err
}

func (s Accounts) InviteName(ctx context.Context, tokenHash string, now time.Time) (string, error) {
	var name string
	err := s.pool.QueryRow(ctx, `select name from invite where token_hash = $1 and used_at is null and expires_at > $2`, tokenHash, now).Scan(&name)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", account.ErrInviteInvalid
	}
	return name, err
}

func (s Accounts) UseInvite(ctx context.Context, tokenHash, login, password string, now time.Time) (int64, error) {
	var id int64
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var name string
		err := tx.QueryRow(ctx, `update invite set used_at = $2 where token_hash = $1 and used_at is null and expires_at > $2 returning name`,
			tokenHash, now).Scan(&name)
		if errors.Is(err, pgx.ErrNoRows) {
			return account.ErrInviteInvalid
		}
		if err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `insert into app_user (login, name, password) values ($1, $2, $3) returning id`, login, name, password).Scan(&id)
		if isTaken(err) {
			return account.ErrLoginTaken
		}
		return err
	})
	return id, err
}
