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

	ai "ms-ai"
	"ms-ai/internal/app"
)

const (
	readHeaderTimeout = 5 * time.Second
	shutdownTimeout   = 10 * time.Second
)

func main() {
	settings := app.SettingsFrom(os.Getenv)
	server := &http.Server{
		Addr:              ":" + settings.Port,
		Handler:           app.Handler(settings),
		ReadHeaderTimeout: readHeaderTimeout,
	}

	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	go shutDownOn(stop, server)

	log.Printf("Hello World from ms-ai %s on http://localhost:%s", ai.Version(), settings.Port)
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
