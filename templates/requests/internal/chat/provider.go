package chat

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
)

type Provider struct {
	Name    string
	KeyName string
	URL     string
	Model   string
	Effort  string
	Price   Price
	IsFree  bool
}

type Price struct {
	Input  float64
	Output float64
}

var providers = []Provider{
	{Name: "openai", KeyName: "OPENAI_API_KEY", URL: "https://api.openai.com/v1", Model: "gpt-6.2-sol", Effort: "none", Price: Price{Input: 2, Output: 10}},
	{Name: "gemini", KeyName: "GEMINI_API_KEY", URL: "https://generativelanguage.googleapis.com/v1beta/openai", Model: "gemini-3.8-flash", Price: Price{Input: 1.5, Output: 7.5}},
	{Name: "ollama", KeyName: "OLLAMA_API_KEY", URL: "http://localhost:11434/v1", IsFree: true},
}

var (
	errModelMissing = errors.New("AI_MODEL is empty: name a model that your Ollama server has and that can call tools")
	errPriceMissing = errors.New("AI_PRICE_USD is empty: a model of your own choice needs its price per million tokens, input/output, like 2/10. The spending limits count with it")
	errPriceBroken  = errors.New("AI_PRICE_USD has to look like 2/10: dollars per million tokens, input/output")
)

func ProviderNamed(name string) (Provider, bool) {
	for _, provider := range providers {
		if provider.Name == name {
			return provider, true
		}
	}
	return Provider{}, false
}

func ProviderNames() []string {
	names := make([]string, len(providers))
	for i, provider := range providers {
		names[i] = provider.Name
	}
	return names
}

func (p Provider) With(model, url, price string) (Provider, error) {
	isOwnModel := model != "" && model != p.Model
	if model != "" {
		p.Model = model
	}
	if url != "" {
		p.URL = url
	}
	p.URL = strings.TrimRight(p.URL, "/")
	if p.Model == "" {
		return p, errModelMissing
	}
	if price == "" {
		if isOwnModel && !p.IsFree {
			return p, errPriceMissing
		}
		return p, nil
	}
	input, output, _ := strings.Cut(price, "/")
	var err, other error
	p.Price.Input, err = strconv.ParseFloat(strings.TrimSpace(input), 64)
	p.Price.Output, other = strconv.ParseFloat(strings.TrimSpace(output), 64)
	if err := errors.Join(err, other); err != nil || p.Price.Input < 0 || p.Price.Output < 0 {
		return p, fmt.Errorf("%w, not %q", errPriceBroken, price)
	}
	return p, nil
}
