package store

import (
	"errors"
	"testing"

	"sf-requests/internal/request"
)

func TestAPlaceBelongsToOnePersonAndOutlivesItsFolder(t *testing.T) {
	s := openStore(t)
	shelves := Shelves{s}
	grace, henry := addUser(t, s, "grace"), addUser(t, s, "henry")
	r := addRequest(t, s, grace)
	folder, err := shelves.AddFolder(t.Context(), grace, "Orders")
	if err != nil {
		t.Fatal(err)
	}
	if err := shelves.Put(t.Context(), henry, r.ID, request.Place{FolderID: folder.ID}); !errors.Is(err, request.ErrFolderMissing) {
		t.Fatalf("used the folder of someone else: %v", err)
	}
	for _, place := range []request.Place{{FolderID: folder.ID}, {FolderID: folder.ID, Archived: true}} {
		if err := shelves.Put(t.Context(), grace, r.ID, place); err != nil {
			t.Fatal(err)
		}
		if places, err := shelves.Places(t.Context(), grace); err != nil || places[r.ID] != place {
			t.Fatalf("places %v, error %v", places, err)
		}
	}
	if places, _ := shelves.Places(t.Context(), henry); len(places) != 0 {
		t.Fatalf("moved for someone else: %v", places)
	}
	if err := shelves.RemoveFolder(t.Context(), henry, folder.ID); !errors.Is(err, request.ErrFolderMissing) {
		t.Fatalf("removed the folder of someone else: %v", err)
	}
	if err := shelves.RemoveFolder(t.Context(), grace, folder.ID); err != nil {
		t.Fatal(err)
	}
	if places, _ := shelves.Places(t.Context(), grace); places[r.ID] != (request.Place{Archived: true}) {
		t.Fatalf("after removal %v", places)
	}
}

func TestFolderNamesAreUniqueForOnePerson(t *testing.T) {
	s := openStore(t)
	shelves := Shelves{s}
	grace, henry := addUser(t, s, "grace"), addUser(t, s, "henry")
	first, _ := shelves.AddFolder(t.Context(), grace, "Stock")
	second, _ := shelves.AddFolder(t.Context(), grace, "Shipping")
	if _, err := shelves.AddFolder(t.Context(), grace, "Stock"); !errors.Is(err, request.ErrFolderTaken) {
		t.Fatalf("got %v", err)
	}
	if err := shelves.RenameFolder(t.Context(), grace, second.ID, "Stock"); !errors.Is(err, request.ErrFolderTaken) {
		t.Fatalf("got %v", err)
	}
	if _, err := shelves.AddFolder(t.Context(), henry, "Stock"); err != nil {
		t.Fatal(err)
	}
	if err := shelves.RenameFolder(t.Context(), grace, first.ID, "Warehouse"); err != nil {
		t.Fatal(err)
	}
	if folders, _ := shelves.Folders(t.Context(), grace); len(folders) != 2 || folders[0].Name != "Warehouse" {
		t.Fatalf("folders %v", folders)
	}
}

func TestOnlyTheLatestStepsComeBackInOrder(t *testing.T) {
	s := openStore(t)
	r := addRequest(t, s, addUser(t, s, "grace"))
	steps := make([]request.Step, shownSteps+5)
	for i := range steps {
		steps[i] = request.Step{Kind: request.StepRead, Detail: string(rune('a' + i%26)), At: noon}
	}
	if _, err := (Requests{s}).Update(t.Context(), r.ID, func(*request.Request) (request.Change, error) {
		return request.Change{Steps: steps}, nil
	}); err != nil {
		t.Fatal(err)
	}
	found, err := Requests{s}.Steps(t.Context(), r.ID)
	if err != nil || len(found) != shownSteps || found[0].Detail != "f" || found[0].ID >= found[1].ID {
		t.Fatalf("%d steps, first %+v, error %v", len(found), found[0], err)
	}
}
