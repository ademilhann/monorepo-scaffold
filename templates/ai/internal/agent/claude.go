package agent

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"sf-ai/internal/request"
)

const (
	claudeAPI     = "https://api.anthropic.com"
	apiVersion    = "2023-06-01"
	maxTokens     = 16_000
	effort        = "low"
	answerTimeout = 5 * time.Minute
	refusal       = "refusal"
)

var ErrRefused = errors.New("the model declined to answer")

//go:embed prompts/chat.md
var chatPrompt string

type Claude struct {
	key    string
	model  string
	url    string
	client *http.Client
}

func NewClaude(url, key, model string) Claude {
	return Claude{key: key, model: model, url: strings.TrimRight(url, "/"), client: &http.Client{Timeout: answerTimeout}}
}

type claudeMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type claudeOutput struct {
	Effort string `json:"effort"`
}

type claudeRequest struct {
	Model     string          `json:"model"`
	MaxTokens int             `json:"max_tokens"`
	System    string          `json:"system"`
	Output    claudeOutput    `json:"output_config"`
	Messages  []claudeMessage `json:"messages"`
}

type claudeAnswer struct {
	StopReason string `json:"stop_reason"`
	Content    []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	} `json:"content"`
}

func (c Claude) Answer(ctx context.Context, history []request.Message) (string, error) {
	response, err := c.post(ctx, c.question(history))
	if err != nil {
		return "", err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return "", fmt.Errorf("the Claude API answered %s", response.Status)
	}
	var answer claudeAnswer
	if err := json.NewDecoder(response.Body).Decode(&answer); err != nil {
		return "", err
	}
	if answer.StopReason == refusal {
		return "", ErrRefused
	}
	return answer.text(), nil
}

func (c Claude) question(history []request.Message) claudeRequest {
	messages := make([]claudeMessage, len(history))
	for i, message := range history {
		messages[i] = claudeMessage{Role: string(message.Role), Content: message.Text}
	}
	return claudeRequest{
		Model:     c.model,
		MaxTokens: maxTokens,
		System:    chatPrompt,
		Output:    claudeOutput{Effort: effort},
		Messages:  messages,
	}
}

func (c Claude) post(ctx context.Context, question claudeRequest) (*http.Response, error) {
	body, err := json.Marshal(question)
	if err != nil {
		return nil, err
	}
	call, err := http.NewRequestWithContext(ctx, http.MethodPost, c.url+"/v1/messages", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	call.Header.Set("Content-Type", "application/json")
	call.Header.Set("X-Api-Key", c.key)
	call.Header.Set("Anthropic-Version", apiVersion)
	return c.client.Do(call)
}

func (a claudeAnswer) text() string {
	var text strings.Builder
	for _, block := range a.Content {
		if block.Type == "text" {
			text.WriteString(block.Text)
		}
	}
	return text.String()
}
