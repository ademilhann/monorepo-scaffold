package github

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"sf-requests/internal/request"
)

const (
	callTimeout      = 30 * time.Second
	pageSize         = 100
	releaseMark      = "<!-- release-on-approval -->"
	releaseDone      = "**Released.**"
	releaseEmpty     = "**Merged.**"
	releaseTakenBack = "**The release was taken back.**"
	releaseBroken    = "**The release is broken"
	botAccount       = "Bot"
)

type Config struct {
	AppID      string
	PrivateKey string
	Owner      string
	Name       string
	Branch     string
	Approvers  []string
	Rules      request.Rules
	APIURL     string
	RemoteURL  string
}

type Repository struct {
	app       *app
	checkout  Checkout
	approvers []string
}

func New(config Config, now func() time.Time) (*Repository, error) {
	key, err := parseKey(config.PrivateKey)
	if err != nil {
		return nil, err
	}
	return &Repository{
		app: &app{
			id: config.AppID, key: key, owner: config.Owner, repository: config.Name, apiURL: config.APIURL,
			http: &http.Client{Timeout: callTimeout}, now: now,
		},
		checkout: Checkout{Remote: config.RemoteURL, Branch: config.Branch, Rules: config.Rules}, approvers: config.Approvers,
	}, nil
}

func (r *Repository) ReadToken(ctx context.Context) (string, error) {
	return r.app.token(ctx, reading)
}

func (r *Repository) Check(ctx context.Context, patch []byte) error {
	token, err := r.app.token(ctx, reading)
	if err != nil {
		return err
	}
	return r.checkout.Check(ctx, token, patch)
}

type pull struct {
	Number  int
	State   string
	Merged  bool
	HTMLURL string `json:"html_url"`
}

func (r *Repository) Propose(ctx context.Context, proposal request.Proposal) (request.Pull, error) {
	token, err := r.app.token(ctx, publishing)
	if err != nil {
		return request.Pull{}, err
	}
	var open []pull
	query := url.Values{"state": {"open"}, "head": {r.app.owner + ":" + proposal.Branch}}
	if err := r.app.call(ctx, token, http.MethodGet, r.app.repoPath("/pulls?"+query.Encode()), nil, &open); err != nil {
		return request.Pull{}, err
	}
	if len(open) > 0 {
		return request.Pull{Number: open[0].Number, URL: open[0].HTMLURL}, nil
	}
	work, err := r.checkout.open(ctx, token)
	if err != nil {
		return request.Pull{}, err
	}
	defer work.close()
	if err := work.apply(ctx, proposal.Patch); err != nil {
		return request.Pull{}, err
	}
	if err := work.publish(ctx, proposal.Branch, proposal.Message); err != nil {
		return request.Pull{}, err
	}
	var created pull
	if err := r.app.call(ctx, token, http.MethodPost, r.app.repoPath("/pulls"), map[string]any{
		"title": proposal.Title, "body": proposal.Body, "head": proposal.Branch, "base": r.checkout.Branch,
	}, &created); err != nil {
		return request.Pull{}, err
	}
	r.askForApproval(ctx, token, created.Number)
	return request.Pull{Number: created.Number, URL: created.HTMLURL}, nil
}

func (r *Repository) askForApproval(ctx context.Context, token string, number int) {
	path := r.app.repoPath(fmt.Sprintf("/pulls/%d/requested_reviewers", number))
	if err := r.app.call(ctx, token, http.MethodPost, path, map[string]any{"reviewers": r.approvers}, nil); err != nil {
		slog.Warn("could not ask for a review", "pull", number, "error", err)
	}
}

func (r *Repository) Track(ctx context.Context, number int) (request.PullState, error) {
	token, err := r.app.token(ctx, following)
	if err != nil {
		return "", err
	}
	var current pull
	if err := r.app.call(ctx, token, http.MethodGet, r.app.repoPath(fmt.Sprintf("/pulls/%d", number)), nil, &current); err != nil {
		return "", err
	}
	if current.State == "open" {
		return request.PullOpen, nil
	}
	if !current.Merged {
		return request.PullDeclined, nil
	}
	return r.releaseState(ctx, token, number)
}

type comment struct {
	Body string
	User struct{ Type string }
}

func (r *Repository) releaseState(ctx context.Context, token string, number int) (request.PullState, error) {
	state := request.PullOpen
	for page := 1; ; page++ {
		var comments []comment
		path := r.app.repoPath(fmt.Sprintf("/issues/%d/comments?per_page=%d&page=%d", number, pageSize, page))
		if err := r.app.call(ctx, token, http.MethodGet, path, nil, &comments); err != nil {
			return "", err
		}
		for _, comment := range comments {
			if comment.User.Type == botAccount && strings.Contains(comment.Body, releaseMark) {
				state = verdictOf(comment.Body, state)
			}
		}
		if len(comments) < pageSize {
			return state, nil
		}
	}
}

func verdictOf(report string, before request.PullState) request.PullState {
	switch {
	case strings.Contains(report, releaseDone), strings.Contains(report, releaseEmpty):
		return request.PullLive
	case strings.Contains(report, releaseTakenBack), strings.Contains(report, releaseBroken):
		return request.PullReverted
	}
	return before
}
