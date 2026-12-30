package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	api "sf-api"
	"sf-api/internal/app"
	"sf-api/internal/cs/setting"
)

const (
	readHeaderTimeout = 5 * time.Second
	shutdownTimeout   = 10 * time.Second
)

func main() {
	settings := setting.FromEnvironment(os.Getenv, api.Version())
	server := &http.Server{
		Addr:              ":" + settings.Port,
		Handler:           app.Handler(settings),
		ReadHeaderTimeout: readHeaderTimeout,
	}

	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	go shutDownOn(stop, server)

	log.Printf("Hello World from sf-api %s on http://localhost:%s", settings.Version, settings.Port)
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func shutDownOn(stop context.Context, server *http.Server) {
	<-stop.Done()
	deadline, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := server.Shutdown(deadline); err != nil {
		log.Print(err)
	}
}
