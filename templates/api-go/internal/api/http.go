package api

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"

	"sf-api/internal/tech/fault"
)

const unexpected = "unexpected"

type Endpoint func(*http.Request) (any, error)

type errorResponse struct {
	Code string `json:"code"`
}

func JSON(endpoint Endpoint) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		body, err := endpoint(r)
		if err != nil {
			writeError(w, err)
			return
		}
		write(w, http.StatusOK, body)
	}
}

func Ready(w http.ResponseWriter, _ *http.Request) {
	if _, err := w.Write([]byte("OK")); err != nil {
		log.Print(err)
	}
}

func AllowOrigin(origin string, next http.Handler) http.Handler {
	if origin == "" {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", origin)
		next.ServeHTTP(w, r)
	})
}

func writeError(w http.ResponseWriter, err error) {
	var known fault.Fault
	if errors.As(err, &known) {
		write(w, http.StatusBadRequest, errorResponse{Code: known.Code})
		return
	}
	log.Print(err)
	write(w, http.StatusInternalServerError, errorResponse{Code: unexpected})
}

func write(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		log.Print(err)
	}
}
