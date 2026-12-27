package domain

import (
	"unicode/utf8"

	"ms-api/internal/tech/fault"
	"ms-api/internal/tool/text"
)

const maxNameLength = 50

var ErrNameTooLong = fault.New("greeting.name-too-long")

type Greeting struct {
	Message string
}

type AudienceClient interface {
	DefaultName() string
}

type Service struct {
	Audience AudienceClient
}

func (s Service) Greet(name string) (Greeting, error) {
	name = text.Clean(name)
	if name == "" {
		name = s.Audience.DefaultName()
	}
	if utf8.RuneCountInString(name) > maxNameLength {
		return Greeting{}, ErrNameTooLong
	}
	return Greeting{Message: "Hello " + name}, nil
}
