package main

import (
	"cmp"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"ms-requests/internal/request"
)

const (
	defaultPort    = "8080"
	defaultScreens = "ui/dist"
	centsPerDollar = 100
	encrypted      = "https://"

	escapedLineBreak = `\n`
)

type settings struct {
	databaseURL   string
	anthropicKey  string
	githubAppID   string
	githubAppKey  string
	adminLogin    string
	adminName     string
	adminPassword string
	siteURL       string
	port          string
	screens       string
	zone          *time.Location
	limits        request.Limits
}

func (s settings) isEncrypted() bool {
	return strings.HasPrefix(s.siteURL, encrypted)
}

func readSettings(read func(string) string) (settings, error) {
	found := settings{port: cmp.Or(read("PORT"), defaultPort), screens: cmp.Or(read("SCREENS"), defaultScreens), limits: request.DefaultLimits()}
	var missing []string
	for name, target := range map[string]*string{
		"DATABASE_URL":           &found.databaseURL,
		"ANTHROPIC_API_KEY":      &found.anthropicKey,
		"GITHUB_APP_ID":          &found.githubAppID,
		"GITHUB_APP_PRIVATE_KEY": &found.githubAppKey,
		"ADMIN_LOGIN":            &found.adminLogin,
		"ADMIN_NAME":             &found.adminName,
		"ADMIN_PASSWORD":         &found.adminPassword,
		"SITE_URL":               &found.siteURL,
	} {
		if *target = read(name); *target == "" {
			missing = append(missing, name)
		}
	}
	if len(missing) > 0 {
		slices.Sort(missing)
		return settings{}, fmt.Errorf("these settings are empty: %s", strings.Join(missing, ", "))
	}
	found.githubAppKey = strings.ReplaceAll(found.githubAppKey, escapedLineBreak, "\n")
	for name, target := range map[string]*int64{
		"CHAT_LIMIT_USD":  &found.limits.ChatCents,
		"BUILD_LIMIT_USD": &found.limits.BuildCents,
		"MONTH_LIMIT_USD": &found.limits.MonthCents,
	} {
		if err := readDollars(name, read(name), target); err != nil {
			return settings{}, err
		}
	}
	zone, err := time.LoadLocation(read("TIME_ZONE"))
	if err != nil {
		return settings{}, fmt.Errorf("TIME_ZONE is not a time zone: %w", err)
	}
	found.zone = zone
	return found, nil
}

func readDollars(name, value string, cents *int64) error {
	if value == "" {
		return nil
	}
	dollars, err := strconv.ParseInt(value, 10, 32)
	if err != nil || dollars <= 0 {
		return fmt.Errorf("%s must be a whole number of dollars", name)
	}
	*cents = dollars * centsPerDollar
	return nil
}
