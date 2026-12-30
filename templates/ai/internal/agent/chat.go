package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"sf-ai/internal/request"
)

const (
	systemRole     = "system"
	contentRefused = "content_filter"
)

type Chat struct {
	name   string
	key    string
	model  string
	url    string
	client *http.Client
}

func NewChat(name, url, key, model string) Chat {
	return Chat{name: name, key: key, model: model, url: strings.TrimRight(url, "/"), client: &http.Client{Timeout: answerTimeout}}
}

type chatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
	Refusal string `json:"refusal,omitempty"`
}

type chatRequest struct {
	Model     string        `json:"model"`
	MaxTokens int           `json:"max_completion_tokens"`
	Messages  []chatMessage `json:"messages"`
}

type chatAnswer struct {
	Choices []struct {
		FinishReason string      `json:"finish_reason"`
		Message      chatMessage `json:"message"`
	} `json:"choices"`
}

func (c Chat) Answer(ctx context.Context, history []request.Message) (string, error) {
	response, err := c.post(ctx, c.question(history))
	if err != nil {
		return "", err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return "", fmt.Errorf("%s answered %s", c.name, response.Status)
	}
	var answer chatAnswer
	if err := json.NewDecoder(response.Body).Decode(&answer); err != nil {
		return "", err
	}
	if len(answer.Choices) == 0 {
		return "", fmt.Errorf("%s answered without a text", c.name)
	}
	choice := answer.Choices[0]
	if choice.FinishReason == contentRefused || choice.Message.Refusal != "" {
		return "", ErrRefused
	}
	return choice.Message.Content, nil
}

func (c Chat) question(history []request.Message) chatRequest {
	messages := []chatMessage{{Role: systemRole, Content: chatPrompt}}
	for _, message := range history {
		messages = append(messages, chatMessage{Role: string(message.Role), Content: message.Text})
	}
	return chatRequest{Model: c.model, MaxTokens: maxTokens, Messages: messages}
}

func (c Chat) post(ctx context.Context, question chatRequest) (*http.Response, error) {
	body, err := json.Marshal(question)
	if err != nil {
		return nil, err
	}
	call, err := http.NewRequestWithContext(ctx, http.MethodPost, c.url+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	call.Header.Set("Content-Type", "application/json")
	if c.key != "" {
		call.Header.Set("Authorization", "Bearer "+c.key)
	}
	return c.client.Do(call)
}
