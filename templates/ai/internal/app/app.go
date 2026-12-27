package app

import (
	"cmp"
	"net/http"

	"ms-ai/internal/account"
	"ms-ai/internal/agent"
	"ms-ai/internal/request"
	"ms-ai/internal/store"
	"ms-ai/internal/web"
)

const (
	defaultPort    = "8080"
	defaultModel   = "claude-opus-5-6"
	defaultScreens = "ui/dist"
)

type Settings struct {
	Port    string
	Screens string
	Key     string
	Model   string
}

func SettingsFrom(read func(string) string) Settings {
	return Settings{
		Port:    cmp.Or(read("PORT"), defaultPort),
		Screens: cmp.Or(read("SCREENS"), defaultScreens),
		Key:     read("ANTHROPIC_API_KEY"),
		Model:   cmp.Or(read("AI_MODEL"), defaultModel),
	}
}

func Handler(settings Settings) http.Handler {
	return web.Server{
		Requests: request.Service{Store: store.NewMemory(), Agent: agentFor(settings)},
		User:     account.Guest(),
		Screens:  http.FileServer(http.Dir(settings.Screens)),
	}.Handler()
}

func agentFor(settings Settings) request.Agent {
	if settings.Key == "" {
		return agent.Scripted{}
	}
	return agent.NewClaude(settings.Key, settings.Model)
}
