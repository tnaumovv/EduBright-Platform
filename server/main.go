package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func envOr(key, fallback string) string {
	if value, ok := os.LookupEnv(key); ok && value != "" {
		return value
	}
	return fallback
}

func run() error {
	app, err := newApp(envOr("DATABASE_PATH", ".data/edubright.sqlite"), envOr("FRONTEND_DIR", "dist"))
	if err != nil {
		return err
	}
	defer app.db.Close()

	listener, err := net.Listen("tcp4", net.JoinHostPort("127.0.0.1", envOr("PORT", "4173")))
	if err != nil {
		return err
	}
	server := &http.Server{
		Handler:           app,
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	errs := make(chan error, 1)
	go func() {
		errs <- server.Serve(listener)
	}()
	log.Printf("EduBright · http://%s", listener.Addr())
	select {
	case err := <-errs:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
		timeout, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(timeout); err != nil {
			server.Close()
			return err
		}
		return nil
	}
}
