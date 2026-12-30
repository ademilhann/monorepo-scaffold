package agent

import (
	"github.com/anthropics/anthropic-sdk-go/v2"

	"sf-requests/internal/briefing"
)

type toolConfig = anthropic.BetaManagedAgentsAgentToolConfigParamsUnion

func workingTools() anthropic.BetaAgentNewParamsToolUnion {
	return toolset()
}

func readingTools() anthropic.BetaAgentNewParamsToolUnion {
	return toolset(append(writingOff(), toolConfig{OfBash: &anthropic.BetaManagedAgentsBashToolConfigParams{Enabled: anthropic.Bool(false)}})...)
}

func writingOff() []toolConfig {
	return []toolConfig{
		{OfWrite: &anthropic.BetaManagedAgentsWriteToolConfigParams{Enabled: anthropic.Bool(false)}},
		{OfEdit: &anthropic.BetaManagedAgentsEditToolConfigParams{Enabled: anthropic.Bool(false)}},
	}
}

func toolset(configs ...toolConfig) anthropic.BetaAgentNewParamsToolUnion {
	return anthropic.BetaAgentNewParamsToolUnion{OfAgentToolset20260401: &anthropic.BetaManagedAgentsAgentToolset20260401Params{
		DefaultConfig: anthropic.BetaManagedAgentsAgentToolsetDefaultConfigParams{
			PermissionPolicy: anthropic.BetaManagedAgentsAgentToolsetDefaultConfigParamsPermissionPolicyUnion{
				OfAlwaysAllow: &anthropic.BetaManagedAgentsAlwaysAllowPolicyParam{},
			},
		},
		Configs: append(configs,
			toolConfig{OfWebFetch: &anthropic.BetaManagedAgentsWebFetchToolConfigParams{Enabled: anthropic.Bool(false)}},
			toolConfig{OfWebSearch: &anthropic.BetaManagedAgentsWebSearchToolConfigParams{Enabled: anthropic.Bool(false)}},
		),
	}}
}

func customTools(tools []briefing.Tool) []anthropic.BetaAgentNewParamsToolUnion {
	made := make([]anthropic.BetaAgentNewParamsToolUnion, len(tools))
	for i, tool := range tools {
		made[i].OfCustom = &anthropic.BetaManagedAgentsCustomToolParams{
			Name: tool.Name, Description: tool.Description,
			InputSchema: anthropic.BetaManagedAgentsCustomToolInputSchemaParam{Properties: tool.Properties, Required: tool.Required},
		}
	}
	return made
}
