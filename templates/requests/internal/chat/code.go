package chat

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"sf-requests/internal/briefing"
)

const (
	linesPerRead = 800
	filesPerList = 400
	hitsPerFind  = 150
	maxLine      = 400
)

type Code interface {
	Files(ctx context.Context, folder string) ([]string, error)
	Read(ctx context.Context, file string) (string, error)
	Search(ctx context.Context, pattern, folder string) ([]string, error)
}

type codeCall struct {
	Folder  string `json:"folder"`
	File    string `json:"file"`
	Pattern string `json:"pattern"`
	From    int    `json:"from"`
}

func text(description string) map[string]any {
	return map[string]any{"type": "string", "description": description}
}

func codeTools() []briefing.Tool {
	return []briefing.Tool{
		{Name: "list_files", Description: "List the files below a folder of the repository.",
			Properties: map[string]any{"folder": text("Path from the root, such as code/shop. Empty for the whole repository")}, Required: []string{"folder"}},
		{Name: "search_files", Description: "Search the text of the files with an extended regular expression, ignoring case. Answers with file, line number and line.",
			Properties: map[string]any{"pattern": text("The regular expression"), "folder": text("Search only below this path. Empty for the whole repository")}, Required: []string{"pattern", "folder"}},
		{Name: "read_file", Description: fmt.Sprintf("Read a text file, %d lines at a time.", linesPerRead),
			Properties: map[string]any{"file": text("Path from the root"), "from": map[string]any{"type": "integer", "description": "First line to read, counted from 1"}}, Required: []string{"file", "from"}},
	}
}

type reader func(ctx context.Context, code Code, call codeCall) (string, error)

var readers = map[string]reader{
	"list_files": func(ctx context.Context, code Code, call codeCall) (string, error) {
		files, err := code.Files(ctx, call.Folder)
		return shown(files, filesPerList, "files, name a folder further down"), err
	},
	"search_files": func(ctx context.Context, code Code, call codeCall) (string, error) {
		hits, err := code.Search(ctx, call.Pattern, call.Folder)
		return shown(hits, hitsPerFind, "hits, search for something narrower"), err
	},
	"read_file": func(ctx context.Context, code Code, call codeCall) (string, error) {
		content, err := code.Read(ctx, call.File)
		if err != nil {
			return "", err
		}
		lines := strings.Split(content, "\n")
		from := min(max(call.From, 1), len(lines))
		return shown(lines[from-1:], linesPerRead, "lines, read on from the next one"), nil
	},
}

func look(ctx context.Context, code Code, name, arguments string) string {
	var call codeCall
	if err := json.Unmarshal([]byte(arguments), &call); err != nil {
		return "The arguments are not valid JSON. Call the tool again."
	}
	found, err := readers[name](ctx, code, call)
	if err != nil {
		return "That did not work: " + err.Error()
	}
	return found
}

func shown(lines []string, limit int, rest string) string {
	if len(lines) == 0 {
		return "Nothing found."
	}
	left := len(lines) - limit
	if left > 0 {
		lines = lines[:limit]
	}
	cut := make([]string, len(lines))
	for i, line := range lines {
		if letters := []rune(line); len(letters) > maxLine {
			line = string(letters[:maxLine]) + "…"
		}
		cut[i] = line
	}
	text := strings.Join(cut, "\n")
	if left > 0 {
		text += fmt.Sprintf("\n(%d more %s)", left, rest)
	}
	return text
}
