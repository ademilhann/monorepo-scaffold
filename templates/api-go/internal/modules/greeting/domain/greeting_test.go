package domain

import (
	"errors"
	"strings"
	"testing"
)

type audience string

func (a audience) DefaultName() string { return string(a) }

var service = Service{Audience: audience("World")}

func TestWithoutANameTheDefaultAudienceIsGreeted(t *testing.T) {
	greeting, err := service.Greet("  ")
	if err != nil || greeting.Message != "Hello World" {
		t.Errorf("got %q, %v", greeting.Message, err)
	}
}

func TestANameIsGreeted(t *testing.T) {
	greeting, err := service.Greet(" Ada ")
	if err != nil || greeting.Message != "Hello Ada" {
		t.Errorf("got %q, %v", greeting.Message, err)
	}
}

func TestANameMayHaveFiftyCharacters(t *testing.T) {
	if _, err := service.Greet(strings.Repeat("ş", maxNameLength)); err != nil {
		t.Error(err)
	}
	if _, err := service.Greet(strings.Repeat("ş", maxNameLength+1)); !errors.Is(err, ErrNameTooLong) {
		t.Errorf("got %v", err)
	}
}
