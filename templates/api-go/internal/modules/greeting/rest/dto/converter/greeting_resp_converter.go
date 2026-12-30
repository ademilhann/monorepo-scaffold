package converter

import (
	"sf-api/internal/modules/greeting/domain"
	"sf-api/internal/modules/greeting/rest/dto/resp"
)

func ToReadGreetingResponse(greeting domain.Greeting) resp.ReadGreetingResponse {
	return resp.ReadGreetingResponse{Message: greeting.Message}
}
