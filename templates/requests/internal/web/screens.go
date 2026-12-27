package web

import (
	"io/fs"
	"net/http"
	"path"
	"strings"
)

const (
	assetFolder = "assets/"
	mainScreen  = "index.html"

	manifestEnding = ".webmanifest"
)

func (s *Server) screen(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
	isAsset := strings.HasPrefix(name, assetFolder)
	found, err := fs.Stat(s.screens, name)
	exists := err == nil && !found.IsDir()
	switch {
	case exists && isAsset:
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	case isAsset:
		http.NotFound(w, r)
		return
	default:
		w.Header().Set("Cache-Control", "no-cache")
	}
	if !exists {
		name = mainScreen
	}
	if name == mainScreen {
		page, err := fs.ReadFile(s.screens, mainScreen)
		if err != nil {
			fail(w, r, err)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(page)
		return
	}
	if strings.HasSuffix(name, manifestEnding) {
		w.Header().Set("Content-Type", "application/manifest+json")
	}
	http.ServeFileFS(w, r, s.screens, name)
}
