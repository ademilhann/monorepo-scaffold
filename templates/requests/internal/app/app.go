package app

import (
	"context"
	"errors"
	"io/fs"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"sf-requests/internal/account"
	"sf-requests/internal/push"
	"sf-requests/internal/request"
	"sf-requests/internal/store"
	"sf-requests/internal/web"
)

const (
	readTimeout  = 15 * time.Second
	writeTimeout = time.Minute
	idleTimeout  = 2 * time.Minute
	stopTimeout  = 20 * time.Second

	announceEvery = 10 * time.Second
)

type Admin struct {
	Login    string
	Name     string
	Password string
}

type Config struct {
	Address    string
	Web        web.Config
	Admin      Admin
	Limits     request.Limits
	Rules      request.Rules
	Zone       *time.Location
	TickEvery  time.Duration
	OutputWait time.Duration
	Screens    fs.FS
}

func Run(ctx context.Context, config Config, database *store.Store, agents request.Agents, repository request.Repository) error {
	accounts := account.NewService(store.Accounts{Store: database}, time.Now)
	if err := accounts.EnsureAdmin(ctx, config.Admin.Login, config.Admin.Name, config.Admin.Password); err != nil {
		return err
	}
	requests := store.Requests{Store: database}
	service := request.NewService(requests, agents, config.Limits, time.Now)
	organizer := request.NewOrganizer(requests, store.Shelves{Store: database})
	courier, err := push.NewCourier(ctx, database, config.Web.SiteURL, time.Now)
	if err != nil {
		return err
	}
	announcer := request.NewAnnouncer(requests, store.Mailbox{Store: database}, courier, config.Limits, time.Now, config.Zone)
	engine := request.NewEngine(requests, agents, repository, config.Rules, config.Web.SiteURL, time.Now, config.OutputWait)
	server := &http.Server{
		Addr: config.Address, Handler: web.NewServer(config.Web, accounts, service, organizer, announcer, database.Ping, config.Screens).Handler(),
		ReadTimeout: readTimeout, WriteTimeout: writeTimeout, IdleTimeout: idleTimeout,
	}

	ctx, stop := context.WithCancel(ctx)
	defer stop()
	var background sync.WaitGroup
	background.Go(func() { engine.Run(ctx, config.TickEvery) })
	background.Go(func() { announcer.Run(ctx, announceEvery) })
	background.Go(func() {
		<-ctx.Done()
		closing, done := context.WithTimeout(context.Background(), stopTimeout)
		defer done()
		if err := server.Shutdown(closing); err != nil {
			slog.Warn("could not stop cleanly", "error", err)
		}
	})
	slog.Info("listening", "address", config.Address, "version", config.Web.Version)
	err = server.ListenAndServe()
	stop()
	background.Wait()
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}
