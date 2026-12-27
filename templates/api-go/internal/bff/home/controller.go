package home

import (
	"net/http"

	"ms-api/internal/cs/setting"
	"ms-api/internal/modules/greeting/domain"
)

type HomeResponse struct {
	Greeting string `json:"greeting"`
	Version  string `json:"version"`
}

type Controller struct {
	Greetings domain.Service
	Settings  setting.Settings
}

func (c Controller) Home(*http.Request) (any, error) {
	greeting, err := c.Greetings.Greet("")
	return HomeResponse{Greeting: greeting.Message, Version: c.Settings.Version}, err
}
