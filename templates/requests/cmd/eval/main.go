package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"ms-requests/internal/agent"
	"ms-requests/internal/evaluation"
	"ms-requests/internal/github"
	"ms-requests/internal/request"
	"ms-requests/internal/rules"
	"ms-requests/internal/store"
)

const (
	casesFile  = "eval/cases.json"
	resultsDir = "eval/results"
	tickEvery  = 2 * time.Second
	outputWait = 3 * time.Second
	patience   = 90 * time.Minute
	unlimited  = 1 << 40
)

var errCasesFailed = errors.New("some cases failed")

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	only := flag.String("only", "", "case names, separated by commas")
	kind := flag.String("kind", "chat", "chat, build or all")
	atOnce := flag.Int("at-once", 4, "cases that run at the same time")
	flag.Parse()
	if err := run(ctx, *only, *kind, *atOnce); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context, only, kind string, atOnce int) error {
	cases, err := chosenCases(only, kind)
	if err != nil {
		return err
	}
	database, err := store.Open(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer database.Close()
	accounts := store.Accounts{Store: database}
	if err := accounts.SaveAdmin(ctx, "evaluation", "Evaluation", ""); err != nil {
		return err
	}
	user, err := accounts.UserByLogin(ctx, "evaluation")
	if err != nil {
		return err
	}

	file, err := rules.Read()
	if err != nil {
		return err
	}
	limits := request.DefaultLimits()
	limits.MonthCents = unlimited
	url := os.Getenv("REPOSITORY_URL")
	repository := readOnlyRepository{
		token:    os.Getenv("REPOSITORY_READ_TOKEN"),
		checkout: github.Checkout{Remote: url + ".git", Branch: file.Repository.Branch, Rules: file.Rules},
	}
	key := os.Getenv("ANTHROPIC_API_KEY")
	if key == "" || url == "" || repository.token == "" {
		return errors.New("ANTHROPIC_API_KEY, REPOSITORY_URL and REPOSITORY_READ_TOKEN are required")
	}
	agents := agent.NewClient(agent.Config{APIKey: key, RepositoryURL: url, Branch: file.Repository.Branch, Rules: file.Rules, Limits: limits}, database, repository)
	requests := store.Requests{Store: database}
	engine := request.NewEngine(requests, agents, repository, file.Rules, "http://localhost", time.Now, outputWait)
	engineContext, stopEngine := context.WithCancel(ctx)
	defer stopEngine()
	go engine.Run(engineContext, tickEvery)

	if err := os.MkdirAll(resultsDir, 0o755); err != nil {
		return err
	}
	verdicts := evaluation.Runner{
		Store: requests, Service: request.NewService(requests, agents, limits, time.Now),
		People: evaluation.NewModels(key), Viewer: request.Viewer{ID: user.ID, Admin: true}, Limits: limits,
		LookEvery: tickEvery, Patience: patience, KeepPatch: keepPatch,
	}.Run(ctx, cases, atOnce)
	fmt.Print(evaluation.Report(verdicts))
	if err := save(verdicts); err != nil {
		return err
	}
	for _, verdict := range verdicts {
		if !verdict.Passed() {
			return errCasesFailed
		}
	}
	return nil
}

func chosenCases(only, kind string) (evaluation.Cases, error) {
	file, err := os.Open(casesFile)
	if err != nil {
		return evaluation.Cases{}, err
	}
	defer file.Close()
	cases, err := evaluation.ReadCases(file)
	if err != nil {
		return evaluation.Cases{}, err
	}
	if only != "" {
		return cases.Only(strings.Split(only, ","))
	}
	switch kind {
	case "chat":
		cases.Build = nil
	case "build":
		cases.Chat = nil
	case "all":
	default:
		return evaluation.Cases{}, errors.New("kind is chat, build or all")
	}
	return cases, nil
}

func keepPatch(name string, patch []byte) error {
	return os.WriteFile(filepath.Join(resultsDir, name+".patch"), patch, 0o644)
}

func save(verdicts []evaluation.Verdict) error {
	content, err := json.MarshalIndent(verdicts, "", "  ")
	if err != nil {
		return err
	}
	name := time.Now().Format("2006-01-02-150405") + ".json"
	return os.WriteFile(filepath.Join(resultsDir, name), content, 0o644)
}

type readOnlyRepository struct {
	token    string
	checkout github.Checkout
}

func (r readOnlyRepository) ReadToken(context.Context) (string, error) {
	return r.token, nil
}

func (r readOnlyRepository) Check(ctx context.Context, patch []byte) error {
	return r.checkout.Check(ctx, r.token, patch)
}

func (r readOnlyRepository) Propose(context.Context, request.Proposal) (request.Pull, error) {
	return request.Pull{}, errors.New("an evaluation opens no pull request")
}

func (r readOnlyRepository) Track(context.Context, int) (request.PullState, error) {
	return request.PullOpen, nil
}
