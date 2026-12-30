package main

import (
	"cmp"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"sf-requests/internal/chat"
	"sf-requests/internal/request"
)

const (
	defaultPort    = "8080"
	defaultScreens = "ui/dist"
	centsPerDollar = 100
	encrypted      = "https://"
	claude         = "claude"
	claudeKeyName  = "ANTHROPIC_API_KEY"

	escapedLineBreak = `\n`
)

type settings struct {
	databaseURL   string
	provider      string
	agentKey      string
	model         chat.Provider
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
	found := settings{provider: cmp.Or(read("AI_PROVIDER"), claude), port: cmp.Or(read("PORT"), defaultPort), screens: cmp.Or(read("SCREENS"), defaultScreens), limits: request.DefaultLimits()}
	keyName, err := found.chooseModel(read)
	if err != nil {
		return settings{}, err
	}
	var missing []string
	for name, target := range map[string]*string{
		"DATABASE_URL":           &found.databaseURL,
		keyName:                  &found.agentKey,
		"GITHUB_APP_ID":          &found.githubAppID,
		"GITHUB_APP_PRIVATE_KEY": &found.githubAppKey,
		"ADMIN_LOGIN":            &found.adminLogin,
		"ADMIN_NAME":             &found.adminName,
		"ADMIN_PASSWORD":         &found.adminPassword,
		"SITE_URL":               &found.siteURL,
	} {
		if *target = read(name); *target == "" && !(name == keyName && found.model.IsFree) {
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

func (s *settings) chooseModel(read func(string) string) (keyName string, err error) {
	if s.provider == claude {
		return claudeKeyName, nil
	}
	known, found := chat.ProviderNamed(s.provider)
	if !found {
		return "", fmt.Errorf("AI_PROVIDER is %q, but it has to be one of %s", s.provider, strings.Join(append([]string{claude}, chat.ProviderNames()...), ", "))
	}
	s.model, err = known.With(read("AI_MODEL"), read("AI_URL"), read("AI_PRICE_USD"))
	return known.KeyName, err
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
