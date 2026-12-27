package agent

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"

	"ms-requests/internal/request"
)

const (
	mountPath    = "/workspace/repository"
	maxFileBytes = 20 << 20
)

type TokenSource interface {
	ReadToken(ctx context.Context) (string, error)
}

type Config struct {
	APIKey        string
	RepositoryURL string
	Branch        string
	Rules         request.Rules
	Limits        request.Limits
}

type Client struct {
	api      anthropic.Client
	config   Config
	registry Registry
	tokens   TokenSource
	mu       sync.Mutex
	crew     *crew
}

func NewClient(config Config, registry Registry, tokens TokenSource, options ...option.RequestOption) *Client {
	options = append([]option.RequestOption{option.WithAPIKey(config.APIKey)}, options...)
	return &Client{api: anthropic.NewClient(options...), config: config, registry: registry, tokens: tokens}
}

func (c *Client) StartChat(ctx context.Context, title string) (string, error) {
	ready, err := c.prepare(ctx)
	if err != nil {
		return "", err
	}
	return c.start(ctx, title, ready.chat, ready.chatRoom, c.config.Limits.ChatCents)
}

func (c *Client) StartBuild(ctx context.Context, title string) (string, error) {
	ready, err := c.prepare(ctx)
	if err != nil {
		return "", err
	}
	return c.start(ctx, title, ready.lead, ready.workshop, c.config.Limits.BuildCents)
}

func (c *Client) start(ctx context.Context, title, agentID, environmentID string, cents int64) (string, error) {
	token, err := c.tokens.ReadToken(ctx)
	if err != nil {
		return "", err
	}
	session, err := c.api.Beta.Sessions.New(ctx, anthropic.BetaSessionNewParams{
		Agent:         anthropic.BetaSessionNewParamsAgentUnion{OfString: anthropic.String(agentID)},
		EnvironmentID: environmentID,
		Title:         anthropic.String(title),
		Budget: anthropic.BetaManagedAgentsBudgetLimitParam{MaxListCost: anthropic.BetaMonetaryAmountParam{
			Amount: strconv.FormatInt(cents, 10), Currency: anthropic.BetaCurrencyUsd,
		}},
		Resources: []anthropic.BetaSessionNewParamsResourceUnion{{OfGitHubRepository: &anthropic.BetaManagedAgentsGitHubRepositoryResourceParams{
			URL: c.config.RepositoryURL, MountPath: anthropic.String(mountPath), AuthorizationToken: token,
			Checkout: anthropic.BetaManagedAgentsGitHubRepositoryResourceParamsCheckoutUnion{OfBranch: &anthropic.BetaManagedAgentsBranchCheckoutParam{Name: c.config.Branch}},
		}}},
	})
	if err != nil {
		return "", err
	}
	return session.ID, nil
}

func (c *Client) Send(ctx context.Context, session string, outgoing request.Outgoing, attachments []request.Attachment) error {
	event := anthropic.BetaManagedAgentsEventParamsUnion{}
	said := &anthropic.BetaManagedAgentsTextBlockParam{Text: outgoing.Text}
	if outgoing.CallID != "" {
		event.OfUserCustomToolResult = &anthropic.BetaManagedAgentsUserCustomToolResultEventParams{
			CustomToolUseID: outgoing.CallID, IsError: anthropic.Bool(outgoing.IsError),
			Content: []anthropic.BetaManagedAgentsUserCustomToolResultEventParamsContentUnion{{OfText: said}},
		}
		for _, attachment := range attachments {
			event.OfUserCustomToolResult.Content = append(event.OfUserCustomToolResult.Content,
				anthropic.BetaManagedAgentsUserCustomToolResultEventParamsContentUnion{OfImage: imageOf(attachment), OfDocument: documentOf(attachment)})
		}
	} else {
		if err := c.renewToken(ctx, session); err != nil {
			return err
		}
		event.OfUserMessage = &anthropic.BetaManagedAgentsUserMessageEventParams{
			Content: []anthropic.BetaManagedAgentsUserMessageEventParamsContentUnion{{OfText: said}},
		}
		for _, attachment := range attachments {
			event.OfUserMessage.Content = append(event.OfUserMessage.Content,
				anthropic.BetaManagedAgentsUserMessageEventParamsContentUnion{OfImage: imageOf(attachment), OfDocument: documentOf(attachment)})
		}
	}
	err := c.post(ctx, session, event)
	var refused *anthropic.Error
	if len(attachments) > 0 && errors.As(err, &refused) && (refused.StatusCode == http.StatusBadRequest || refused.StatusCode == http.StatusRequestEntityTooLarge) {
		return fmt.Errorf("%w: %w", request.ErrAttachmentRefused, err)
	}
	return err
}

func documentOf(attachment request.Attachment) *anthropic.BetaManagedAgentsDocumentBlockParam {
	if attachment.IsPicture() {
		return nil
	}
	document := &anthropic.BetaManagedAgentsDocumentBlockParam{Title: anthropic.String(attachment.Name)}
	if attachment.Type == request.PDF {
		document.Source.OfBase64 = &anthropic.BetaManagedAgentsBase64DocumentSourceParam{Data: base64.StdEncoding.EncodeToString(attachment.Content), MediaType: request.PDF}
	} else {
		document.Source.OfText = &anthropic.BetaManagedAgentsPlainTextDocumentSourceParam{Data: attachment.Text()}
	}
	return document
}

func imageOf(picture request.Attachment) *anthropic.BetaManagedAgentsImageBlockParam {
	if !picture.IsPicture() {
		return nil
	}
	return &anthropic.BetaManagedAgentsImageBlockParam{Source: anthropic.BetaManagedAgentsImageBlockSourceUnionParam{
		OfBase64: &anthropic.BetaManagedAgentsBase64ImageSourceParam{Data: base64.StdEncoding.EncodeToString(picture.Content), MediaType: picture.Type},
	}}
}

func (c *Client) Interrupt(ctx context.Context, session string) error {
	return c.post(ctx, session, anthropic.BetaManagedAgentsEventParamsUnion{OfUserInterrupt: &anthropic.BetaManagedAgentsUserInterruptEventParams{}})
}

func (c *Client) post(ctx context.Context, session string, event anthropic.BetaManagedAgentsEventParamsUnion) error {
	_, err := c.api.Beta.Sessions.Events.Send(ctx, session, anthropic.BetaSessionEventSendParams{Events: []anthropic.BetaManagedAgentsEventParamsUnion{event}})
	return err
}

func (c *Client) renewToken(ctx context.Context, session string) error {
	token, err := c.tokens.ReadToken(ctx)
	if err != nil {
		return err
	}
	resources, err := c.api.Beta.Sessions.Resources.List(ctx, session, anthropic.BetaSessionResourceListParams{})
	if err != nil {
		return err
	}
	for _, resource := range resources.Data {
		if resource.Type != "github_repository" {
			continue
		}
		if _, err := c.api.Beta.Sessions.Resources.Update(ctx, resource.ID, anthropic.BetaSessionResourceUpdateParams{SessionID: session, AuthorizationToken: token}); err != nil {
			return err
		}
	}
	return nil
}

func (c *Client) Read(ctx context.Context, session string, since time.Time) (request.Feed, error) {
	current, err := c.api.Beta.Sessions.Get(ctx, session, anthropic.BetaSessionGetParams{})
	if err != nil {
		return request.Feed{}, err
	}
	feed := request.Feed{}
	if amount := current.Usage.ListCost.Amount; amount != "" {
		if feed.Cents, err = strconv.ParseInt(amount, 10, 64); err != nil {
			return request.Feed{}, fmt.Errorf("unreadable cost %q", amount)
		}
	}
	events := c.api.Beta.Sessions.Events.ListAutoPaging(ctx, session, anthropic.BetaSessionEventListParams{
		CreatedAtGte: anthropic.Time(since),
		Types: []anthropic.BetaManagedAgentsSessionEventType{
			anthropic.BetaManagedAgentsSessionEventTypeAgentMessage,
			anthropic.BetaManagedAgentsSessionEventTypeAgentCustomToolUse,
			anthropic.BetaManagedAgentsSessionEventTypeAgentToolUse,
			anthropic.BetaManagedAgentsSessionEventTypeAgentThreadMessageSent,
		},
	})
	for events.Next() {
		if entry, wanted := entryOf(events.Current()); wanted {
			feed.Entries = append(feed.Entries, entry)
		}
	}
	if err := events.Err(); err != nil {
		return request.Feed{}, err
	}
	feed.State, err = c.stateOf(ctx, session, current.Status)
	return feed, err
}

func entryOf(event anthropic.BetaManagedAgentsSessionEventUnion) (request.Entry, bool) {
	if event.ProcessedAt.IsZero() {
		return request.Entry{}, false
	}
	entry := request.Entry{ID: event.ID, At: event.ProcessedAt}
	switch typed := event.AsAny().(type) {
	case anthropic.BetaManagedAgentsAgentMessageEvent:
		var said strings.Builder
		for _, block := range typed.Content {
			said.WriteString(block.Text)
		}
		entry.Text = said.String()
	case anthropic.BetaManagedAgentsAgentCustomToolUseEvent:
		if typed.EvaluatedPermission == anthropic.BetaManagedAgentsAgentEvaluatedPermissionDeny {
			return request.Entry{}, false
		}
		input, err := json.Marshal(typed.Input)
		if err != nil {
			return request.Entry{}, false
		}
		entry.Call = &request.Call{Name: typed.Name, Input: input}
	case anthropic.BetaManagedAgentsAgentToolUseEvent:
		entry.Step = stepOf(typed.Name, typed.Input)
		return entry, entry.Step != nil
	case anthropic.BetaManagedAgentsAgentThreadMessageSentEvent:
		entry.Step = &request.Step{Kind: request.StepReview}
	default:
		return request.Entry{}, false
	}
	return entry, true
}

func (c *Client) stateOf(ctx context.Context, session string, status anthropic.BetaManagedAgentsSessionStatus) (request.SessionState, error) {
	switch status {
	case anthropic.BetaManagedAgentsSessionStatusTerminated:
		return request.SessionBroken, nil
	case anthropic.BetaManagedAgentsSessionStatusIdle:
	default:
		return request.SessionRunning, nil
	}
	page, err := c.api.Beta.Sessions.Events.List(ctx, session, anthropic.BetaSessionEventListParams{
		Types: []anthropic.BetaManagedAgentsSessionEventType{anthropic.BetaManagedAgentsSessionEventTypeSessionStatusIdle},
		Order: anthropic.BetaSessionEventListParamsOrderDesc, Limit: anthropic.Int(1),
	})
	if err != nil {
		return "", err
	}
	if len(page.Data) == 0 {
		return request.SessionEnded, nil
	}
	idle, isIdle := page.Data[0].AsAny().(anthropic.BetaManagedAgentsSessionStatusIdleEvent)
	if !isIdle {
		return request.SessionEnded, nil
	}
	switch idle.StopReason.Type {
	case "requires_action":
		return request.SessionWaiting, nil
	case "budget_reached":
		return request.SessionOutOfCash, nil
	case "retries_exhausted":
		return request.SessionBroken, nil
	}
	return request.SessionEnded, nil
}

func (c *Client) Outputs(ctx context.Context, session string) (map[string]string, error) {
	type found struct {
		id string
		at time.Time
	}
	newest := map[string]found{}
	files := c.api.Beta.Files.ListAutoPaging(ctx, anthropic.BetaFileListParams{
		ScopeID: anthropic.String(session), Betas: []anthropic.AnthropicBeta{anthropic.AnthropicBetaManagedAgents2026_04_01},
	})
	for files.Next() {
		file := files.Current()
		if known, seen := newest[file.Filename]; file.Downloadable && (!seen || file.CreatedAt.After(known.at)) {
			newest[file.Filename] = found{id: file.ID, at: file.CreatedAt}
		}
	}
	if err := files.Err(); err != nil {
		return nil, err
	}
	ids := map[string]string{}
	for name, file := range newest {
		ids[name] = file.id
	}
	return ids, nil
}

func (c *Client) Download(ctx context.Context, fileID string) ([]byte, error) {
	response, err := c.api.Files.Download(ctx, fileID, anthropic.FileDownloadParams{})
	var refused *anthropic.Error
	if errors.As(err, &refused) && refused.StatusCode == http.StatusNotFound {
		return nil, fmt.Errorf("%w: %w", request.ErrFileGone, err)
	}
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	content, err := io.ReadAll(io.LimitReader(response.Body, maxFileBytes+1))
	if err == nil && len(content) > maxFileBytes {
		return nil, fmt.Errorf("the file %s is larger than %d bytes", fileID, maxFileBytes)
	}
	return content, err
}
