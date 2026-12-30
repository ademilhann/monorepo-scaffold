package github

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"slices"
	"strings"

	"sf-requests/internal/request"
)

const (
	committer     = "sf-requests"
	committerMail = "sf-requests@users.noreply.github.com"
	maxListed     = 10
)

var connectionProblems = []string{"promisor remote", "unable to access", "Could not read from remote"}

var plainModes = []string{"000000", "100644", "100755"}

type Checkout struct {
	Remote string
	Branch string
	Rules  request.Rules
}

type workspace struct {
	Checkout
	folder string
	token  string
}

func (c Checkout) Check(ctx context.Context, token string, patch []byte) error {
	work, err := c.open(ctx, token)
	if err != nil {
		return err
	}
	defer work.close()
	return work.apply(ctx, patch)
}

func (c Checkout) open(ctx context.Context, token string) (*workspace, error) {
	return c.clone(ctx, token, "--filter=blob:none")
}

func (c Checkout) copy(ctx context.Context, token string) (*workspace, error) {
	return c.clone(ctx, token)
}

func (c Checkout) clone(ctx context.Context, token string, options ...string) (*workspace, error) {
	folder, err := os.MkdirTemp("", "sf-requests-git-")
	if err != nil {
		return nil, err
	}
	w := &workspace{Checkout: c, folder: folder, token: token}
	if _, err := w.git(ctx, nil, append(append([]string{"clone", "--quiet", "--bare", "--depth=1"}, options...), "--single-branch", "--branch", c.Branch, c.Remote, ".")...); err != nil {
		w.close()
		return nil, err
	}
	if _, err := w.git(ctx, nil, "read-tree", w.Branch); err != nil {
		w.close()
		return nil, err
	}
	return w, nil
}

func (w *workspace) close() {
	os.RemoveAll(w.folder)
}

func (w *workspace) apply(ctx context.Context, patch []byte) error {
	if len(bytes.TrimSpace(patch)) == 0 {
		return &request.PatchError{Problem: "change.patch is empty"}
	}
	if _, err := w.git(ctx, patch, "apply", "--cached", "--whitespace=nowarn", "-"); err != nil {
		var failure *gitError
		if errors.As(err, &failure) && !failure.isConnection() {
			return &request.PatchError{Problem: "change.patch does not apply to the newest " + w.Branch + ", fetch it, merge it and create the patch again:\n" + failure.output}
		}
		return err
	}
	return w.checkChanges(ctx)
}

func (w *workspace) checkChanges(ctx context.Context) error {
	raw, err := w.git(ctx, nil, "diff", "--cached", "--raw", "--no-renames", "-z", w.Branch)
	if err != nil {
		return err
	}
	parts := strings.Split(strings.TrimRight(string(raw), "\x00"), "\x00")
	if len(parts) < 2 {
		return &request.PatchError{Problem: "change.patch changes nothing on the newest " + w.Branch}
	}
	var outside, special []string
	for i := 0; i+1 < len(parts); i += 2 {
		file := parts[i+1]
		if !w.Rules.MayChange(file) {
			outside = append(outside, file)
		}
		if mode := strings.Fields(parts[i])[1]; !slices.Contains(plainModes, mode) {
			special = append(special, file)
		}
	}
	if len(outside) > 0 {
		return &request.PatchError{Problem: "these files are outside the folders a request may change, leave them as they are on " + w.Branch + ": " + shortList(outside)}
	}
	if len(special) > 0 {
		return &request.PatchError{Problem: "links and submodules are not accepted: " + shortList(special)}
	}
	return nil
}

func (w *workspace) publish(ctx context.Context, branch, message string) error {
	tree, err := w.git(ctx, nil, "write-tree")
	if err != nil {
		return err
	}
	commit, err := w.git(ctx, []byte(message), "commit-tree", strings.TrimSpace(string(tree)), "-p", w.Branch, "-F", "-")
	if err != nil {
		return err
	}
	_, err = w.git(ctx, nil, "push", "--quiet", "--force", "origin", strings.TrimSpace(string(commit))+":refs/heads/"+branch)
	return err
}

type gitError struct {
	action string
	code   int
	output string
}

func (e *gitError) Error() string {
	return fmt.Sprintf("git %s ended with %d: %s", e.action, e.code, e.output)
}

func (e *gitError) isConnection() bool {
	return slices.ContainsFunc(connectionProblems, func(sign string) bool { return strings.Contains(e.output, sign) })
}

func (w *workspace) git(ctx context.Context, input []byte, arguments ...string) ([]byte, error) {
	command := exec.CommandContext(ctx, "git", arguments...)
	command.Dir = w.folder
	command.Stdin = bytes.NewReader(input)
	command.Env = append(os.Environ(),
		"GIT_TERMINAL_PROMPT=0",
		"GIT_AUTHOR_NAME="+committer, "GIT_AUTHOR_EMAIL="+committerMail,
		"GIT_COMMITTER_NAME="+committer, "GIT_COMMITTER_EMAIL="+committerMail,
		"GIT_CONFIG_COUNT=1", "GIT_CONFIG_KEY_0=http.https://github.com/.extraheader",
		"GIT_CONFIG_VALUE_0=Authorization: Basic "+base64.StdEncoding.EncodeToString([]byte("x-access-token:"+w.token)),
	)
	var output, problem bytes.Buffer
	command.Stdout, command.Stderr = &output, &problem
	err := command.Run()
	var exit *exec.ExitError
	if errors.As(err, &exit) {
		return nil, &gitError{action: arguments[0], code: exit.ExitCode(), output: strings.TrimSpace(problem.String())}
	}
	return output.Bytes(), err
}

func shortList(files []string) string {
	if len(files) > maxListed {
		return strings.Join(files[:maxListed], ", ") + fmt.Sprintf(" and %d more", len(files)-maxListed)
	}
	return strings.Join(files, ", ")
}
