package rules

import (
	_ "embed"
	"encoding/json"

	"sf-requests/internal/request"
)

//go:embed rules.json
var content []byte

type Repository struct {
	Owner     string   `json:"owner"`
	Name      string   `json:"name"`
	Branch    string   `json:"branch"`
	Approvers []string `json:"approvers"`
}

type File struct {
	Repository Repository    `json:"repository"`
	Rules      request.Rules `json:"rules"`
}

func Read() (File, error) {
	var file File
	err := json.Unmarshal(content, &file)
	return file, err
}
