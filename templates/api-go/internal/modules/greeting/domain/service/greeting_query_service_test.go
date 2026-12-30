package service

import (
	"errors"
	"strings"
	"testing"

	"sf-api/internal/modules/greeting/domain"
)

type audience string

func (a audience) DefaultName() string { return string(a) }

var greetings = GreetingQueryService{Audience: audience("World")}

func TestWithoutANameTheDefaultAudienceIsGreeted(t *testing.T) {
	greeting, err := greetings.Greet("  ")
	if err != nil || greeting.Message != "Hello World" {
		t.Errorf("got %q, %v", greeting.Message, err)
	}
}

func TestANameIsGreeted(t *testing.T) {
	greeting, err := greetings.Greet(" Ada ")
	if err != nil || greeting.Message != "Hello Ada" {
		t.Errorf("got %q, %v", greeting.Message, err)
	}
}

func TestANameMayHaveFiftyCharacters(t *testing.T) {
	if _, err := greetings.Greet(strings.Repeat("é", domain.MaxNameLength)); err != nil {
		t.Error(err)
	}
	if _, err := greetings.Greet(strings.Repeat("é", domain.MaxNameLength+1)); !errors.Is(err, domain.ErrNameTooLong) {
		t.Errorf("got %v", err)
	}
}
