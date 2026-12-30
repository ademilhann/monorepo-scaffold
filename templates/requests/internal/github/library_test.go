package github

import (
	"errors"
	"reflect"
	"testing"
)

func TestTheLibraryListsReadsAndSearches(t *testing.T) {
	remote, _ := newRemote(t)
	_, repository := newRepository(t, remote, nil)
	library := repository.Library()
	t.Cleanup(library.Close)
	if files, err := library.Files(t.Context(), ""); err != nil || !reflect.DeepEqual(files, []string{"Makefile", page}) {
		t.Errorf("files %v, %v", files, err)
	}
	for _, folder := range []string{"code/shop", "/code/shop/", "../code/shop"} {
		if files, err := library.Files(t.Context(), folder); err != nil || !reflect.DeepEqual(files, []string{page}) {
			t.Errorf("%s: files %v, %v", folder, files, err)
		}
	}
	if content, err := library.Read(t.Context(), page); err != nil || content != "one\ntwo\nthree\n" {
		t.Errorf("read %q, %v", content, err)
	}
	for _, file := range []string{"nothing.ts", "../../etc/passwd", "--help", ""} {
		if _, err := library.Read(t.Context(), file); !errors.Is(err, errNoSuchFile) {
			t.Errorf("%q: got %v", file, err)
		}
	}
	if hits, err := library.Search(t.Context(), "T(WO|EN)", ""); err != nil || !reflect.DeepEqual(hits, []string{page + ":2:two"}) {
		t.Errorf("hits %v, %v", hits, err)
	}
	if hits, err := library.Search(t.Context(), "--nowhere", "code"); err != nil || len(hits) != 0 {
		t.Errorf("hits %v, %v", hits, err)
	}
	if _, err := library.Search(t.Context(), "(", ""); err == nil {
		t.Error("a broken pattern found something")
	}
}
