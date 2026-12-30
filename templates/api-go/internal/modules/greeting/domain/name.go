package domain

import (
	"unicode/utf8"

	"sf-api/internal/tech/fault"
	"sf-api/internal/tool/text"
)

const MaxNameLength = 50

var ErrNameTooLong = fault.New("greeting.name-too-long")

type Name struct {
	value string
}

func NameOf(given string) (Name, error) {
	name := text.Clean(given)
	if utf8.RuneCountInString(name) > MaxNameLength {
		return Name{}, ErrNameTooLong
	}
	return Name{value: name}, nil
}

func (n Name) IsEmpty() bool {
	return n.value == ""
}
