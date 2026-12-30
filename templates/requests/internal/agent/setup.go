package agent

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"

	"github.com/anthropics/anthropic-sdk-go/v2"

	"sf-requests/internal/briefing"
)

const (
	chatName     = "sf-requests chat"
	leadName     = "sf-requests lead"
	reviewerName = "sf-requests reviewer"
	chatRoom     = "sf-requests chat room"
	workshop     = "sf-requests workshop"
	leadEffort   = "high"
	chatEffort   = "medium"
	reviewEffort = "medium"
)

var (
	workshopHosts = []string{"mirror.gcr.io", "storage.googleapis.com", "nodejs.org", "github.com"}
)

type Registry interface {
	AgentSetup(ctx context.Context, name string) (remoteID, fingerprint string, err error)
	SaveAgentSetup(ctx context.Context, name, remoteID, fingerprint string) error
}

type crew struct {
	chat     string
	lead     string
	chatRoom string
	workshop string
}

func (c *Client) prepare(ctx context.Context) (crew, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.crew != nil {
		return *c.crew, nil
	}
	var ready crew
	var reviewer string
	var err error
	steps := []func() error{
		func() error { ready.chatRoom, err = c.ensureEnvironment(ctx, chatRoomSpec()); return err },
		func() error { ready.workshop, err = c.ensureEnvironment(ctx, workshopSpec()); return err },
		func() error { ready.chat, err = c.ensureAgent(ctx, chatSpec(c.config)); return err },
		func() error { reviewer, err = c.ensureAgent(ctx, reviewerSpec(c.config)); return err },
		func() error { ready.lead, err = c.ensureAgent(ctx, leadSpec(c.config, reviewer)); return err },
	}
	for _, step := range steps {
		if err := step(); err != nil {
			return crew{}, fmt.Errorf("could not prepare the agents: %w", err)
		}
	}
	c.crew = &ready
	return ready, nil
}

func (c *Client) ensureEnvironment(ctx context.Context, spec anthropic.BetaEnvironmentNewParams) (string, error) {
	return c.ensure(ctx, spec.Name, spec, func(string) (string, error) {
		created, err := c.api.Beta.Environments.New(ctx, spec)
		if err != nil {
			return "", err
		}
		return created.ID, nil
	})
}

func (c *Client) ensureAgent(ctx context.Context, spec anthropic.BetaAgentNewParams) (string, error) {
	return c.ensure(ctx, spec.Name, spec, func(known string) (string, error) {
		if known == "" {
			created, err := c.api.Beta.Agents.New(ctx, spec)
			if err != nil {
				return "", err
			}
			return created.ID, nil
		}
		_, err := c.api.Beta.Agents.Update(ctx, known, anthropic.BetaAgentUpdateParams{
			Model: spec.Model, System: spec.System, Tools: updatedTools(spec.Tools), Multiagent: spec.Multiagent,
		})
		return known, err
	})
}

func (c *Client) ensure(ctx context.Context, name string, spec any, apply func(known string) (string, error)) (string, error) {
	fingerprint, err := fingerprintOf(spec)
	if err != nil {
		return "", err
	}
	known, saved, err := c.registry.AgentSetup(ctx, name)
	if err != nil {
		return "", err
	}
	if known != "" && saved == fingerprint {
		return known, nil
	}
	id, err := apply(known)
	if err != nil {
		return "", err
	}
	return id, c.registry.SaveAgentSetup(ctx, name, id, fingerprint)
}

func fingerprintOf(spec any) (string, error) {
	raw, err := json.Marshal(spec)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:]), nil
}

func updatedTools(tools []anthropic.BetaAgentNewParamsToolUnion) []anthropic.BetaAgentUpdateParamsToolUnion {
	updated := make([]anthropic.BetaAgentUpdateParamsToolUnion, len(tools))
	for i, tool := range tools {
		updated[i] = anthropic.BetaAgentUpdateParamsToolUnion{OfAgentToolset20260401: tool.OfAgentToolset20260401, OfCustom: tool.OfCustom}
	}
	return updated
}

func chatRoomSpec() anthropic.BetaEnvironmentNewParams {
	return environment(chatRoom, &anthropic.BetaLimitedNetworkParams{AllowPackageManagers: anthropic.Bool(false)})
}

func workshopSpec() anthropic.BetaEnvironmentNewParams {
	return environment(workshop, &anthropic.BetaLimitedNetworkParams{AllowPackageManagers: anthropic.Bool(true), AllowedHosts: workshopHosts})
}

func environment(name string, network *anthropic.BetaLimitedNetworkParams) anthropic.BetaEnvironmentNewParams {
	return anthropic.BetaEnvironmentNewParams{
		Name: name,
		Config: anthropic.BetaEnvironmentNewParamsConfigUnion{OfCloud: &anthropic.BetaCloudConfigParams{
			Networking: anthropic.BetaCloudConfigParamsNetworkingUnion{OfLimited: network},
		}},
	}
}

func chatSpec(config Config) anthropic.BetaAgentNewParams {
	return anthropic.BetaAgentNewParams{
		Name:   chatName,
		Model:  model(anthropic.BetaManagedAgentsModelClaudeOpus5_6, chatEffort),
		System: anthropic.String(briefing.Chat(config.place())),
		Tools:  append([]anthropic.BetaAgentNewParamsToolUnion{readingTools()}, customTools(briefing.ChatTools())...),
	}
}

func leadSpec(config Config, reviewer string) anthropic.BetaAgentNewParams {
	return anthropic.BetaAgentNewParams{
		Name:   leadName,
		Model:  model(anthropic.BetaManagedAgentsModelClaudeOpus5_6, leadEffort),
		System: anthropic.String(briefing.Lead(config.place())),
		Tools:  append([]anthropic.BetaAgentNewParamsToolUnion{workingTools()}, customTools(briefing.LeadTools(config.Rules))...),
		Multiagent: anthropic.BetaManagedAgentsMultiagentParamsUnion{OfMultiagent20261001: &anthropic.BetaManagedAgentsMultiagent20261001Params{
			Subagents: anthropic.BetaManagedAgentsMultiagentSubagentsParamsUnion{OfEnabled: &anthropic.BetaManagedAgentsMultiagentSubagentsEnabledParams{
				PredefinedAgents: []anthropic.BetaManagedAgentsMultiagentPredefinedAgentParamsUnion{{OfString: anthropic.String(reviewer)}},
				InlineAgents: anthropic.BetaManagedAgentsMultiagentInlineAgentsParamsUnion{
					OfDisabled: &anthropic.BetaManagedAgentsMultiagentInlineAgentsDisabledParams{},
				},
			}},
			Workflows: anthropic.BetaManagedAgentsMultiagentWorkflowsParamsUnion{
				OfDisabled: &anthropic.BetaManagedAgentsMultiagentWorkflowsDisabledParams{},
			},
		}},
	}
}

func reviewerSpec(config Config) anthropic.BetaAgentNewParams {
	return anthropic.BetaAgentNewParams{
		Name:   reviewerName,
		Model:  model(anthropic.BetaManagedAgentsModelClaudeSonnet5_6, reviewEffort),
		System: anthropic.String(briefing.Reviewer(config.place())),
		Tools:  []anthropic.BetaAgentNewParamsToolUnion{toolset(writingOff()...)},
	}
}

func (c Config) place() briefing.Place {
	return briefing.Place{Repository: mountPath, Branch: c.Branch, Rules: c.Rules}
}

func model(id anthropic.BetaManagedAgentsModel, effort string) anthropic.BetaManagedAgentsModelConfigParams {
	return anthropic.BetaManagedAgentsModelConfigParams{
		ID:     id,
		Effort: anthropic.BetaManagedAgentsModelConfigParamsEffortUnion{OfBetaManagedAgentsModelConfigEffortBetaManagedAgentsEffortLevel: anthropic.String(effort)},
	}
}
