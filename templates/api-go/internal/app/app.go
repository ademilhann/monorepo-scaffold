package app

import (
	"net/http"

	"ms-api/internal/api"
	"ms-api/internal/bff/home"
	"ms-api/internal/cs/setting"
	"ms-api/internal/modules/greeting/domain"
	"ms-api/internal/modules/greeting/infrastructure"
	"ms-api/internal/modules/greeting/rest"
)

func Handler(settings setting.Settings) http.Handler {
	greetings := domain.Service{Audience: infrastructure.GuestAudience{}}

	routes := http.NewServeMux()
	routes.HandleFunc("GET /_monitoring/ready", api.Ready)
	routes.HandleFunc("GET /api/v1/greetings", api.JSON(rest.Controller{Service: greetings}.Greet))
	routes.HandleFunc("GET /bff/v1/home", api.JSON(home.Controller{Greetings: greetings, Settings: settings}.Home))
	return api.AllowOrigin(settings.CorsOrigin, routes)
}
