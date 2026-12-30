package duo

import (
	"context"
	"errors"
	"strings"
	"time"

	"sf-requests/internal/request"
)

const (
	chatMark  = "chat-"
	buildMark = "build-"
)

var errUnknownSession = errors.New("the session belongs to another agent, start the work again")

type Partner interface {
	Start(ctx context.Context, title string) (string, error)
	Send(ctx context.Context, session string, outgoing request.Outgoing, attachments []request.Attachment) error
	Read(ctx context.Context, session string, since time.Time) (request.Feed, error)
	Interrupt(ctx context.Context, session string) error
}

type Builder interface {
	Partner
	Outputs(ctx context.Context, session string) (map[string]string, error)
	Download(ctx context.Context, fileID string) ([]byte, error)
}

type Agents struct {
	Chat  Partner
	Build Builder
}

func (a Agents) StartChat(ctx context.Context, title string) (string, error) {
	id, err := a.Chat.Start(ctx, title)
	return chatMark + id, err
}

func (a Agents) StartBuild(ctx context.Context, title string) (string, error) {
	id, err := a.Build.Start(ctx, title)
	return buildMark + id, err
}

func (a Agents) partnerOf(session string) (Partner, string, error) {
	if id, found := strings.CutPrefix(session, chatMark); found {
		return a.Chat, id, nil
	}
	if id, found := strings.CutPrefix(session, buildMark); found {
		return a.Build, id, nil
	}
	return nil, "", errUnknownSession
}

func (a Agents) Send(ctx context.Context, session string, outgoing request.Outgoing, attachments []request.Attachment) error {
	partner, id, err := a.partnerOf(session)
	if err != nil {
		return err
	}
	return partner.Send(ctx, id, outgoing, attachments)
}

func (a Agents) Read(ctx context.Context, session string, since time.Time) (request.Feed, error) {
	partner, id, err := a.partnerOf(session)
	if err != nil {
		return request.Feed{}, err
	}
	return partner.Read(ctx, id, since)
}

func (a Agents) Interrupt(ctx context.Context, session string) error {
	partner, id, err := a.partnerOf(session)
	if err != nil {
		return err
	}
	return partner.Interrupt(ctx, id)
}

func (a Agents) Outputs(ctx context.Context, session string) (map[string]string, error) {
	return a.Build.Outputs(ctx, strings.TrimPrefix(session, buildMark))
}

func (a Agents) Download(ctx context.Context, fileID string) ([]byte, error) {
	return a.Build.Download(ctx, fileID)
}
