package main

import (
	"cmp"
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"
	"time"

	"ms-requests/internal/app"
	"ms-requests/internal/demo"
	"ms-requests/internal/request"
	"ms-requests/internal/store"
	"ms-requests/internal/web"
)

const (
	freePort  = "8080"
	pace      = 700 * time.Millisecond
	tickEvery = 300 * time.Millisecond
	liveAfter = 2 * time.Minute
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		slog.Error("stopped", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	database, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer database.Close()
	port := cmp.Or(os.Getenv("PORT"), freePort)
	return app.Run(ctx, app.Config{
		Address: "127.0.0.1:" + port,
		Web:     web.Config{Version: "demo", SiteURL: "http://localhost:" + port},
		Admin:   app.Admin{Login: "demo", Name: "Demo Admin", Password: "demo-password"},
		Limits:  request.DefaultLimits(), Rules: demo.Rules(), Zone: time.UTC, TickEvery: tickEvery, Screens: os.DirFS("ui/dist"),
	}, database, demo.NewAgents(pace), demo.NewRepository(liveAfter))
}
