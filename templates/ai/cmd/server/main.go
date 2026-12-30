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

	ai "sf-ai"
	"sf-ai/internal/app"
)

const (
	readHeaderTimeout = 5 * time.Second
	shutdownTimeout   = 10 * time.Second
)

func main() {
	settings := app.SettingsFrom(os.Getenv)
	opened, err := app.Open(context.Background(), settings)
	if err != nil {
		log.Fatal(err)
	}
	server := &http.Server{
		Addr:              ":" + settings.Port,
		Handler:           opened,
		ReadHeaderTimeout: readHeaderTimeout,
	}

	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	go shutDownOn(stop, server)

	log.Printf("Hello World from sf-ai %s on http://localhost:%s", ai.Version(), settings.Port)
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
	if err := opened.Close(); err != nil {
		log.Print(err)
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
