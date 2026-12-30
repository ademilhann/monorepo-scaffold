package database

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
)

type jsonValue struct {
	target any
}

func JSON(target any) jsonValue {
	return jsonValue{target: target}
}

func (j jsonValue) Value() (driver.Value, error) {
	raw, err := json.Marshal(j.target)
	if err != nil || string(raw) == "null" {
		return nil, err
	}
	return string(raw), nil
}

func (j jsonValue) Scan(source any) error {
	switch raw := source.(type) {
	case nil:
		return nil
	case []byte:
		return json.Unmarshal(raw, j.target)
	case string:
		return json.Unmarshal([]byte(raw), j.target)
	}
	return fmt.Errorf("a column with JSON holds %T", source)
}
