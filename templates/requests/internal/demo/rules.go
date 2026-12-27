package demo

import "ms-requests/internal/request"

func Rules() request.Rules {
	return request.Rules{
		Product: "MS", About: "A demo.", BranchPrefix: "agent/request-", ManualStepsHeading: "Manual steps", LongestHeader: 72,
		Scopes: []request.Scope{{Name: scope, HasScreen: true}},
	}
}
