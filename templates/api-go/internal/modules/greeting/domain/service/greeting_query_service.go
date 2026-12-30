package service

import (
	"sf-api/internal/modules/greeting/domain"
	"sf-api/internal/modules/greeting/domain/client"
)

type GreetingQueryService struct {
	Audience client.AudienceClient
}

func (s GreetingQueryService) Greet(given string) (domain.Greeting, error) {
	name, err := domain.NameOf(given)
	if err == nil && name.IsEmpty() {
		name, err = domain.NameOf(s.Audience.DefaultName())
	}
	if err != nil {
		return domain.Greeting{}, err
	}
	return domain.Greet(name), nil
}
