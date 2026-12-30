package demo

import "sf-requests/internal/request"

func Rules() request.Rules {
	return request.Rules{
		Product: "SF", About: "A demo.", BranchPrefix: "agent/request-", ManualStepsHeading: "Manual steps", LongestHeader: 72,
		Scopes: []request.Scope{{Name: scope, HasScreen: true}},
	}
}
