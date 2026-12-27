package store

import (
	"context"

	"github.com/jackc/pgx/v5"

	"ms-requests/internal/request"
)

type Shelves struct {
	*Store
}

func (s Shelves) Folders(ctx context.Context, userID int64) ([]request.Folder, error) {
	rows, err := s.pool.Query(ctx, `select id, name from folder where user_id = $1 order by id`, userID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[request.Folder])
}

func (s Shelves) AddFolder(ctx context.Context, userID int64, name string) (request.Folder, error) {
	folder := request.Folder{Name: name}
	err := s.pool.QueryRow(ctx, `insert into folder (user_id, name) values ($1, $2) returning id`, userID, name).Scan(&folder.ID)
	if isTaken(err) {
		return request.Folder{}, request.ErrFolderTaken
	}
	return folder, err
}

func (s Shelves) RenameFolder(ctx context.Context, userID, folderID int64, name string) error {
	err := s.changeFolder(ctx, `update folder set name = $3 where user_id = $1 and id = $2`, userID, folderID, name)
	if isTaken(err) {
		return request.ErrFolderTaken
	}
	return err
}

func (s Shelves) RemoveFolder(ctx context.Context, userID, folderID int64) error {
	return s.changeFolder(ctx, `delete from folder where user_id = $1 and id = $2`, userID, folderID)
}

func (s Shelves) changeFolder(ctx context.Context, statement string, values ...any) error {
	result, err := s.pool.Exec(ctx, statement, values...)
	if err == nil && result.RowsAffected() == 0 {
		return request.ErrFolderMissing
	}
	return err
}

func (s Shelves) Places(ctx context.Context, userID int64) (map[int64]request.Place, error) {
	rows, err := s.pool.Query(ctx, `select request_id, coalesce(folder_id, 0), archived from place where user_id = $1`, userID)
	if err != nil {
		return nil, err
	}
	places := map[int64]request.Place{}
	var requestID int64
	var place request.Place
	_, err = pgx.ForEachRow(rows, []any{&requestID, &place.FolderID, &place.Archived}, func() error {
		places[requestID] = place
		return nil
	})
	return places, err
}

func (s Shelves) Put(ctx context.Context, userID, requestID int64, place request.Place) error {
	result, err := s.pool.Exec(ctx, `insert into place (user_id, request_id, folder_id, archived)
		select $1, $2, nullif($3::bigint, 0), $4 where $3 = 0 or exists (select 1 from folder where id = $3 and user_id = $1)
		on conflict (user_id, request_id) do update set folder_id = excluded.folder_id, archived = excluded.archived`,
		userID, requestID, place.FolderID, place.Archived)
	if err == nil && result.RowsAffected() == 0 {
		return request.ErrFolderMissing
	}
	return err
}
