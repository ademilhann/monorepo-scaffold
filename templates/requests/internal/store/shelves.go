package store

import (
	"context"

	"sf-requests/internal/database"
	"sf-requests/internal/request"
)

type Shelves struct {
	*Store
}

func (s Shelves) Folders(ctx context.Context, userID int64) ([]request.Folder, error) {
	rows, err := s.db.Query(ctx, `select id, name from folder where user_id = $1 order by id`, userID)
	return database.Collect(rows, err, func(scan func(...any) error) (request.Folder, error) {
		var folder request.Folder
		return folder, scan(&folder.ID, &folder.Name)
	})
}

func (s Shelves) AddFolder(ctx context.Context, userID int64, name string) (request.Folder, error) {
	id, err := s.db.Insert(ctx, `insert into folder (user_id, name) values ($1, $2)`, userID, name)
	if database.IsTaken(err) {
		return request.Folder{}, request.ErrFolderTaken
	}
	return request.Folder{ID: id, Name: name}, err
}

func (s Shelves) RenameFolder(ctx context.Context, userID, folderID int64, name string) error {
	err := s.changeFolder(ctx, `update folder set name = $3 where user_id = $1 and id = $2`, userID, folderID, name)
	if database.IsTaken(err) {
		return request.ErrFolderTaken
	}
	return err
}

func (s Shelves) RemoveFolder(ctx context.Context, userID, folderID int64) error {
	return s.changeFolder(ctx, `delete from folder where user_id = $1 and id = $2`, userID, folderID)
}

func (s Shelves) changeFolder(ctx context.Context, statement string, values ...any) error {
	changed, err := s.db.Exec(ctx, statement, values...)
	if err == nil && changed == 0 {
		return request.ErrFolderMissing
	}
	return err
}

func (s Shelves) Places(ctx context.Context, userID int64) (map[int64]request.Place, error) {
	places := map[int64]request.Place{}
	rows, err := s.db.Query(ctx, `select request_id, coalesce(folder_id, 0), archived from place where user_id = $1`, userID)
	_, err = database.Collect(rows, err, func(scan func(...any) error) (request.Place, error) {
		var requestID int64
		var place request.Place
		err := scan(&requestID, &place.FolderID, &place.Archived)
		places[requestID] = place
		return place, err
	})
	return places, err
}

func (s Shelves) Put(ctx context.Context, userID, requestID int64, place request.Place) error {
	return s.db.Transact(ctx, func(tx database.Session) error {
		var folder *int64
		if place.FolderID != 0 {
			folder = &place.FolderID
			var owned int
			if err := tx.QueryRow(ctx, `select count(*) from folder where id = $1 and user_id = $2`, place.FolderID, userID).Scan(&owned); err != nil {
				return err
			}
			if owned == 0 {
				return request.ErrFolderMissing
			}
		}
		_, err := tx.Exec(ctx, `insert into place (user_id, request_id, folder_id, archived) values ($1, $2, $3, $4)`+
			tx.Kind.Upsert("user_id, request_id", "folder_id", "archived"), userID, requestID, folder, place.Archived)
		return err
	})
}
