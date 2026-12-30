package manager

import (
	"sf-api/internal/modules/greeting/domain/service"
	"sf-api/internal/modules/greeting/rest/dto/converter"
	"sf-api/internal/modules/greeting/rest/dto/resp"
)

type GreetingManager struct {
	Greetings service.GreetingQueryService
}

func (m GreetingManager) Read(name string) (resp.ReadGreetingResponse, error) {
	greeting, err := m.Greetings.Greet(name)
	return converter.ToReadGreetingResponse(greeting), err
}
