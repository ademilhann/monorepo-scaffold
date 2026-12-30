package app

import (
	"net/http"

	"sf-api/internal/api"
	"sf-api/internal/bff/home"
	"sf-api/internal/cs/setting"
	"sf-api/internal/modules/greeting/domain/service"
	"sf-api/internal/modules/greeting/infrastructure/client"
	"sf-api/internal/modules/greeting/rest/controller"
	"sf-api/internal/modules/greeting/rest/manager"
)

func Handler(settings setting.Settings) http.Handler {
	greetings := service.GreetingQueryService{Audience: client.AudienceClientImpl{}}
	greeting := controller.GreetingController{Manager: manager.GreetingManager{Greetings: greetings}}

	routes := http.NewServeMux()
	routes.HandleFunc("GET /_monitoring/ready", api.Ready)
	routes.HandleFunc("GET /api/v1/greetings", api.JSON(greeting.Read))
	routes.HandleFunc("GET /bff/v1/home", api.JSON(home.Controller{Greetings: greetings, Settings: settings}.Home))
	return api.AllowOrigin(settings.CorsOrigin, routes)
}
