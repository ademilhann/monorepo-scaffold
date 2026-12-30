package github

import (
	"bytes"
	"context"
	"errors"
	"path"
	"slices"
	"strings"
	"sync"
	"time"
)

const (
	freshFor    = 10 * time.Minute
	maxFileText = 1 << 20
	noMatch     = 1
)

var (
	errNoSuchFile = errors.New("there is no such file")
	errNotText    = errors.New("this is not a text file")
	errTooLarge   = errors.New("this file is too large to read")
)

type Library struct {
	repository *Repository
	mu         sync.Mutex
	work       *workspace
	openedAt   time.Time
}

func (r *Repository) Library() *Library {
	return &Library{repository: r}
}

func (l *Library) Close() {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.work != nil {
		l.work.close()
		l.work = nil
	}
}

func (l *Library) git(ctx context.Context, arguments ...string) ([]byte, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.work == nil || l.repository.app.now().Sub(l.openedAt) > freshFor {
		token, err := l.repository.app.token(ctx, reading)
		if err != nil {
			return nil, err
		}
		newest, err := l.repository.checkout.copy(ctx, token)
		if err != nil {
			return nil, err
		}
		if l.work != nil {
			l.work.close()
		}
		l.work, l.openedAt = newest, l.repository.app.now()
	}
	return l.work.git(ctx, nil, arguments...)
}

func below(folder string) string {
	return strings.TrimPrefix(path.Clean("/"+folder), "/")
}

func (l *Library) limited(folder string, arguments ...string) []string {
	arguments = append(arguments, "--")
	if folder = below(folder); folder != "" {
		arguments = append(arguments, ":(literal)"+folder)
	}
	return arguments
}

func (l *Library) Files(ctx context.Context, folder string) ([]string, error) {
	listed, err := l.git(ctx, l.limited(folder, "ls-files", "--cached", "-z")...)
	return linesOf(listed, "\x00"), err
}

func (l *Library) Read(ctx context.Context, file string) (string, error) {
	content, err := l.git(ctx, "cat-file", "blob", l.repository.checkout.Branch+":"+below(file))
	var failure *gitError
	switch {
	case errors.As(err, &failure):
		return "", errNoSuchFile
	case err != nil:
		return "", err
	case len(content) > maxFileText:
		return "", errTooLarge
	case bytes.IndexByte(content, 0) >= 0:
		return "", errNotText
	}
	return string(content), nil
}

func (l *Library) Search(ctx context.Context, pattern, folder string) ([]string, error) {
	hits, err := l.git(ctx, l.limited(folder, "grep", "--cached", "-I", "-n", "-i", "-E", "-e", pattern)...)
	var failure *gitError
	if errors.As(err, &failure) && failure.code == noMatch && failure.output == "" {
		return nil, nil
	}
	return linesOf(hits, "\n"), err
}

func linesOf(output []byte, end string) []string {
	return slices.DeleteFunc(strings.Split(string(output), end), func(line string) bool { return line == "" })
}
