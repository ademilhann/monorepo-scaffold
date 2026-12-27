package repotest

import (
	"os"
	"path/filepath"
	"testing"
)

const rootMark = "factory.yml"

func Root(t *testing.T) string {
	t.Helper()
	folder, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	for {
		if _, err := os.Stat(filepath.Join(folder, rootMark)); err == nil {
			return folder
		}
		parent := filepath.Dir(folder)
		if parent == folder {
			t.Skip("runs only inside the monorepo")
		}
		folder = parent
	}
}
