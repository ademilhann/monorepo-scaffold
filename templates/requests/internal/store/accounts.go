package store

import (
	"context"
	"time"

	"sf-requests/internal/account"
	"sf-requests/internal/database"
)

const userColumns = `u.id, u.login, u.name, u.admin, u.disabled, u.password, u.created_at`

type Accounts struct {
	*Store
}

func scanUser(scan func(...any) error) (account.User, error) {
	var user account.User
	err := scan(&user.ID, &user.Login, &user.Name, &user.Admin, &user.Disabled, &user.Password, &user.CreatedAt)
	return user, err
}

func (s Accounts) oneUser(ctx context.Context, query string, args ...any) (account.User, error) {
	user, err := scanUser(s.db.QueryRow(ctx, query, args...).Scan)
	if database.IsMissing(err) {
		return account.User{}, account.ErrNotFound
	}
	return user, err
}

func (s Accounts) SaveAdmin(ctx context.Context, login, name, password string) error {
	return s.db.Transact(ctx, func(tx database.Session) error {
		if _, err := tx.Exec(ctx, `insert into app_user (login, name, admin, disabled, password) values ($1, $2, $3, $4, $5)`+
			tx.Kind.Upsert("login", "name", "admin", "disabled", "password"), login, name, true, false, password); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `delete from sign_in where user_id = (select id from app_user where login = $1)`, login)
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
	rows, err := s.db.Query(ctx, `select `+userColumns+` from app_user u order by u.id`)
	return database.Collect(rows, err, scanUser)
}

func (s Accounts) SetDisabled(ctx context.Context, id int64, disabled bool) error {
	return s.db.Transact(ctx, func(tx database.Session) error {
		changed, err := tx.Exec(ctx, `update app_user set disabled = $2 where id = $1`, id, disabled)
		if err != nil {
			return err
		}
		if changed == 0 {
			return account.ErrNotFound
		}
		_, err = tx.Exec(ctx, `delete from sign_in where user_id = $1`, id)
		return err
	})
}

func (s Accounts) AddSignIn(ctx context.Context, userID int64, tokenHash string, expires time.Time) error {
	if _, err := s.db.Exec(ctx, `delete from sign_in where expires_at < $1`, time.Now()); err != nil {
		return err
	}
	_, err := s.db.Exec(ctx, `insert into sign_in (token_hash, user_id, expires_at) values ($1, $2, $3)`, tokenHash, userID, expires)
	return err
}

func (s Accounts) RemoveSignIn(ctx context.Context, tokenHash string) error {
	_, err := s.db.Exec(ctx, `delete from sign_in where token_hash = $1`, tokenHash)
	return err
}

func (s Accounts) AddInvite(ctx context.Context, tokenHash, name string, expires time.Time) error {
	_, err := s.db.Exec(ctx, `insert into invite (token_hash, name, expires_at) values ($1, $2, $3)`, tokenHash, name, expires)
	return err
}

func (s Accounts) InviteName(ctx context.Context, tokenHash string, now time.Time) (string, error) {
	var name string
	err := s.db.QueryRow(ctx, `select name from invite where token_hash = $1 and used_at is null and expires_at > $2`, tokenHash, now).Scan(&name)
	if database.IsMissing(err) {
		return "", account.ErrInviteInvalid
	}
	return name, err
}

func (s Accounts) UseInvite(ctx context.Context, tokenHash, login, password string, now time.Time) (int64, error) {
	var id int64
	err := s.db.Transact(ctx, func(tx database.Session) error {
		used, err := tx.Exec(ctx, `update invite set used_at = $2 where token_hash = $1 and used_at is null and expires_at > $2`, tokenHash, now)
		if err != nil {
			return err
		}
		if used == 0 {
			return account.ErrInviteInvalid
		}
		var name string
		if err := tx.QueryRow(ctx, `select name from invite where token_hash = $1`, tokenHash).Scan(&name); err != nil {
			return err
		}
		id, err = tx.Insert(ctx, `insert into app_user (login, name, password) values ($1, $2, $3)`, login, name, password)
		if database.IsTaken(err) {
			return account.ErrLoginTaken
		}
		return err
	})
	return id, err
}
