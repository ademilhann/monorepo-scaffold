package app

import (
	"cmp"
	"context"
	"net/http"

	"sf-ai/internal/account"
	"sf-ai/internal/agent"
	"sf-ai/internal/request"
	"sf-ai/internal/store"
	"sf-ai/internal/web"
)

const (
	defaultPort    = "8080"
	defaultScreens = "ui/dist"
)

type Settings struct {
	Port     string
	Screens  string
	Database string
	Agent    agent.Choice
}

func SettingsFrom(read func(string) string) Settings {
	provider := cmp.Or(read("AI_PROVIDER"), agent.DefaultProvider)
	return Settings{
		Port:     cmp.Or(read("PORT"), defaultPort),
		Screens:  cmp.Or(read("SCREENS"), defaultScreens),
		Database: read("DATABASE_URL"),
		Agent:    agent.Choice{Provider: provider, Key: read(agent.KeyName(provider)), Model: read("AI_MODEL"), URL: read("AI_URL")},
	}
}

type App struct {
	http.Handler
	Close func() error
}

func Open(ctx context.Context, settings Settings) (App, error) {
	answering, err := agent.New(settings.Agent)
	if err != nil {
		return App{}, err
	}
	conversations, closeStore, err := storeFor(ctx, settings.Database)
	if err != nil {
		return App{}, err
	}
	server := web.Server{
		Requests: request.Service{Store: conversations, Agent: answering},
		User:     account.Guest(),
		Screens:  http.FileServer(http.Dir(settings.Screens)),
	}
	return App{Handler: server.Handler(), Close: closeStore}, nil
}

func storeFor(ctx context.Context, address string) (request.Store, func() error, error) {
	if address == "" {
		return store.NewMemory(), func() error { return nil }, nil
	}
	database, err := store.Open(ctx, address)
	if err != nil {
		return nil, nil, err
	}
	return database, database.Close, nil
}
