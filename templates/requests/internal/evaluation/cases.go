package evaluation

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"

	"ms-requests/internal/request"
)

type Ending string

const (
	EndsWithSummary Ending = "summary"
	EndsWithClosing Ending = "closing"
)

type ChatCase struct {
	Name        string   `json:"name"`
	Change      bool     `json:"change"`
	Opening     string   `json:"opening"`
	Facts       []string `json:"facts"`
	Ending      Ending   `json:"ending"`
	ExistingWay string   `json:"existing_way,omitempty"`
	Loss        string   `json:"loss,omitempty"`
	MustCover   []string `json:"must_cover"`
}

type BuildCase struct {
	Name   string        `json:"name"`
	Change bool          `json:"change"`
	Brief  request.Brief `json:"brief"`
}

type Cases struct {
	Chat  []ChatCase  `json:"chat"`
	Build []BuildCase `json:"build"`
}

func ReadCases(source io.Reader) (Cases, error) {
	decoder := json.NewDecoder(source)
	decoder.DisallowUnknownFields()
	var cases Cases
	if err := decoder.Decode(&cases); err != nil {
		return Cases{}, err
	}
	names := map[string]bool{}
	for _, c := range cases.Chat {
		if err := c.check(); err != nil {
			return Cases{}, fmt.Errorf("%s: %w", c.Name, err)
		}
		names[c.Name] = true
	}
	for _, c := range cases.Build {
		if c.Name == "" || len(c.Brief.Acceptance) == 0 {
			return Cases{}, fmt.Errorf("the build case %q has no name or no acceptance line", c.Name)
		}
		names[c.Name] = true
	}
	if len(names) != len(cases.Chat)+len(cases.Build) {
		return Cases{}, errors.New("two cases have the same name")
	}
	return cases, nil
}

func (c ChatCase) check() error {
	if c.Name == "" || c.Opening == "" || len(c.Facts) == 0 || len(c.MustCover) == 0 {
		return errors.New("name, opening, facts and must_cover are required")
	}
	if c.Ending != EndsWithSummary && c.Ending != EndsWithClosing {
		return errors.New("ending is summary or closing")
	}
	return nil
}

func (c Cases) Only(names []string) (Cases, error) {
	if len(names) == 0 {
		return c, nil
	}
	wanted := map[string]bool{}
	for _, name := range names {
		wanted[name] = true
	}
	var chosen Cases
	for _, one := range c.Chat {
		if wanted[one.Name] {
			chosen.Chat = append(chosen.Chat, one)
			delete(wanted, one.Name)
		}
	}
	for _, one := range c.Build {
		if wanted[one.Name] {
			chosen.Build = append(chosen.Build, one)
			delete(wanted, one.Name)
		}
	}
	for name := range wanted {
		return Cases{}, fmt.Errorf("there is no case named %s", name)
	}
	return chosen, nil
}
