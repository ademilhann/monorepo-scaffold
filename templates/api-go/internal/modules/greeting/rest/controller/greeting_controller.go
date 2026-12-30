package controller

import (
	"net/http"

	"sf-api/internal/modules/greeting/rest/manager"
)

type GreetingController struct {
	Manager manager.GreetingManager
}

func (c GreetingController) Read(r *http.Request) (any, error) {
	return c.Manager.Read(r.URL.Query().Get("name"))
}
