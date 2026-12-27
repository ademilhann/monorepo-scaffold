package text

import "strings"

func Clean(value string) string {
	return strings.Join(strings.Fields(value), " ")
}
