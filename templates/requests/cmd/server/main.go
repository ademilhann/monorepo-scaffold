package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata"

	requests "ms-requests"
	"ms-requests/internal/agent"
	"ms-requests/internal/app"
	"ms-requests/internal/github"
	"ms-requests/internal/rules"
	"ms-requests/internal/store"
	"ms-requests/internal/web"
)

const (
	githubURL  = "https://github.com"
	githubAPI  = "https://api.github.com"
	tickEvery  = 2 * time.Second
	outputWait = 2 * time.Second
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		slog.Error("stopped", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	settings, err := readSettings(os.Getenv)
	if err != nil {
		return err
	}
	file, err := rules.Read()
	if err != nil {
		return err
	}
	repositoryURL := githubURL + "/" + file.Repository.Owner + "/" + file.Repository.Name
	repository, err := github.New(github.Config{
		AppID: settings.githubAppID, PrivateKey: settings.githubAppKey,
		Owner: file.Repository.Owner, Name: file.Repository.Name, Branch: file.Repository.Branch, Approvers: file.Repository.Approvers,
		Rules: file.Rules, APIURL: githubAPI, RemoteURL: repositoryURL + ".git",
	}, time.Now)
	if err != nil {
		return err
	}
	database, err := store.Open(ctx, settings.databaseURL)
	if err != nil {
		return err
	}
	defer database.Close()
	agents := agent.NewClient(agent.Config{
		APIKey: settings.anthropicKey, RepositoryURL: repositoryURL, Branch: file.Repository.Branch, Rules: file.Rules, Limits: settings.limits,
	}, database, repository)
	return app.Run(ctx, app.Config{
		Address: ":" + settings.port,
		Web:     web.Config{Version: requests.Version(), SiteURL: settings.siteURL, Secure: settings.isEncrypted()},
		Admin:   app.Admin{Login: settings.adminLogin, Name: settings.adminName, Password: settings.adminPassword},
		Limits:  settings.limits, Rules: file.Rules, Zone: settings.zone,
		TickEvery: tickEvery, OutputWait: outputWait, Screens: os.DirFS(settings.screens),
	}, database, agents, repository)
}
