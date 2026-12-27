package request

import (
	"context"
	"errors"
	"strings"
)

const maxFolderName = 40

var (
	ErrFolderName    = errors.New("Give the folder a name of at most 40 letters.")
	ErrFolderTaken   = errors.New("You already have a folder with this name.")
	ErrFolderMissing = errors.New("Folder not found.")
)

type Folder struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type Place struct {
	FolderID int64 `json:"folderId"`
	Archived bool  `json:"archived"`
}

type Shelves interface {
	Folders(ctx context.Context, userID int64) ([]Folder, error)
	AddFolder(ctx context.Context, userID int64, name string) (Folder, error)
	RenameFolder(ctx context.Context, userID, folderID int64, name string) error
	RemoveFolder(ctx context.Context, userID, folderID int64) error
	Places(ctx context.Context, userID int64) (map[int64]Place, error)
	Put(ctx context.Context, userID, requestID int64, place Place) error
}

type Organizer struct {
	store   Store
	shelves Shelves
}

func NewOrganizer(store Store, shelves Shelves) *Organizer {
	return &Organizer{store: store, shelves: shelves}
}

func (o *Organizer) Folders(ctx context.Context, viewer Viewer) ([]Folder, error) {
	return o.shelves.Folders(ctx, viewer.ID)
}

func (o *Organizer) AddFolder(ctx context.Context, viewer Viewer, name string) (Folder, error) {
	name, err := folderName(name)
	if err != nil {
		return Folder{}, err
	}
	return o.shelves.AddFolder(ctx, viewer.ID, name)
}

func (o *Organizer) RenameFolder(ctx context.Context, viewer Viewer, folderID int64, name string) error {
	name, err := folderName(name)
	if err != nil {
		return err
	}
	return o.shelves.RenameFolder(ctx, viewer.ID, folderID, name)
}

func (o *Organizer) RemoveFolder(ctx context.Context, viewer Viewer, folderID int64) error {
	return o.shelves.RemoveFolder(ctx, viewer.ID, folderID)
}

func (o *Organizer) Places(ctx context.Context, viewer Viewer) (map[int64]Place, error) {
	return o.shelves.Places(ctx, viewer.ID)
}

func (o *Organizer) Put(ctx context.Context, viewer Viewer, requestID int64, place Place) error {
	r, err := o.store.Find(ctx, requestID)
	if err != nil {
		return err
	}
	if !viewer.maySee(r) {
		return ErrNotFound
	}
	return o.shelves.Put(ctx, viewer.ID, requestID, place)
}

func folderName(name string) (string, error) {
	name = strings.Join(strings.Fields(name), " ")
	if name == "" || len([]rune(name)) > maxFolderName {
		return "", ErrFolderName
	}
	return name, nil
}
