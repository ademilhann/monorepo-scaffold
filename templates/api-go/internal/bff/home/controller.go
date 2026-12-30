package home

import (
	"net/http"

	"sf-api/internal/cs/setting"
	"sf-api/internal/modules/greeting/domain/service"
)

type HomeResponse struct {
	Greeting string `json:"greeting"`
	Version  string `json:"version"`
}

type Controller struct {
	Greetings service.GreetingQueryService
	Settings  setting.Settings
}

func (c Controller) Home(*http.Request) (any, error) {
	greeting, err := c.Greetings.Greet("")
	return HomeResponse{Greeting: greeting.Message, Version: c.Settings.Version}, err
}
