package rest

import (
	"net/http"

	"ms-api/internal/modules/greeting/domain"
)

type GreetingResponse struct {
	Message string `json:"message"`
}

type Controller struct {
	Service domain.Service
}

func (c Controller) Greet(r *http.Request) (any, error) {
	greeting, err := c.Service.Greet(r.URL.Query().Get("name"))
	return GreetingResponse{Message: greeting.Message}, err
}
