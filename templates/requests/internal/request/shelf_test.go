package request

import (
	"context"
	"errors"
	"strings"
	"testing"
)

type recordingShelves struct {
	Shelves
	added []string
	put   map[int64]Place
}

func (r *recordingShelves) AddFolder(_ context.Context, _ int64, name string) (Folder, error) {
	r.added = append(r.added, name)
	return Folder{ID: 1, Name: name}, nil
}

func (r *recordingShelves) Put(_ context.Context, _, requestID int64, place Place) error {
	r.put[requestID] = place
	return nil
}

func TestAFolderNeedsAShortName(t *testing.T) {
	shelves := &recordingShelves{}
	organizer := NewOrganizer(newMemoryStore(), shelves)
	for _, name := range []string{"", "   ", strings.Repeat("é", maxFolderName+1)} {
		if _, err := organizer.AddFolder(context.Background(), Viewer{ID: 7}, name); !errors.Is(err, ErrFolderName) {
			t.Errorf("%q: got %v", name, err)
		}
	}
	if _, err := organizer.AddFolder(context.Background(), Viewer{ID: 7}, "  Order   work "); err != nil || shelves.added[0] != "Order work" {
		t.Errorf("added %v, error %v", shelves.added, err)
	}
}

func TestOnlyAVisibleRequestCanBeMoved(t *testing.T) {
	s := newStage(t)
	id := s.open()
	shelves := &recordingShelves{put: map[int64]Place{}}
	organizer := NewOrganizer(s.store, shelves)
	if err := organizer.Put(context.Background(), Viewer{ID: 8}, id, Place{Archived: true}); !errors.Is(err, ErrNotFound) || len(shelves.put) != 0 {
		t.Fatalf("a stranger moved it: %v", err)
	}
	s.must(organizer.Put(context.Background(), s.owner, id, Place{Archived: true}))
	if !shelves.put[id].Archived {
		t.Fatal("not archived")
	}
}
