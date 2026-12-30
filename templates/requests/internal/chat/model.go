package chat

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"sf-requests/internal/briefing"
)

const (
	answerTimeout = 10 * time.Minute
	maxTokens     = 16_000
	maxAnswer     = 8 << 20
	maxProblem    = 500

	systemRole    = "system"
	userRole      = "user"
	assistantRole = "assistant"
	toolRole      = "tool"
)

var errNothingSaid = errors.New("the model answered with nothing")

type message struct {
	Role       string          `json:"role"`
	Content    json.RawMessage `json:"content,omitempty"`
	ToolCalls  json.RawMessage `json:"tool_calls,omitempty"`
	ToolCallID string          `json:"tool_call_id,omitempty"`
}

type part struct {
	Type  string   `json:"type"`
	Text  string   `json:"text,omitempty"`
	Image *address `json:"image_url,omitempty"`
}

type address struct {
	URL string `json:"url"`
}

type function struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	Parameters  map[string]any `json:"parameters"`
}

type tool struct {
	Type     string   `json:"type"`
	Function function `json:"function"`
}

type toolCall struct {
	ID       string `json:"id"`
	Function struct {
		Name      string `json:"name"`
		Arguments string `json:"arguments"`
	} `json:"function"`
}

type question struct {
	Model     string    `json:"model"`
	Messages  []message `json:"messages"`
	Tools     []tool    `json:"tools"`
	MaxTokens int       `json:"max_completion_tokens"`
	Effort    string    `json:"reasoning_effort,omitempty"`
}

type usage struct {
	Input  int64 `json:"prompt_tokens"`
	Output int64 `json:"completion_tokens"`
}

type answer struct {
	Choices []struct {
		Message message `json:"message"`
	} `json:"choices"`
	Usage usage `json:"usage"`
}

type model struct {
	provider Provider
	key      string
	http     *http.Client
}

func (m model) ask(ctx context.Context, messages []message, tools []tool) (message, usage, error) {
	body, err := json.Marshal(question{Model: m.provider.Model, Messages: messages, Tools: tools, MaxTokens: maxTokens, Effort: m.provider.Effort})
	if err != nil {
		return message{}, usage{}, err
	}
	call, err := http.NewRequestWithContext(ctx, http.MethodPost, m.provider.URL+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return message{}, usage{}, err
	}
	call.Header.Set("Content-Type", "application/json")
	if m.key != "" {
		call.Header.Set("Authorization", "Bearer "+m.key)
	}
	response, err := m.http.Do(call)
	if err != nil {
		return message{}, usage{}, err
	}
	defer response.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(response.Body, maxAnswer))
	if err != nil {
		return message{}, usage{}, err
	}
	if response.StatusCode != http.StatusOK {
		return message{}, usage{}, fmt.Errorf("%s answered %s: %s", m.provider.Name, response.Status, raw[:min(len(raw), maxProblem)])
	}
	var found answer
	if err := json.Unmarshal(raw, &found); err != nil {
		return message{}, usage{}, err
	}
	if len(found.Choices) == 0 {
		return message{}, found.Usage, errNothingSaid
	}
	said := found.Choices[0].Message
	said = message{Role: assistantRole, Content: said.Content, ToolCalls: said.ToolCalls}
	if said.text() == "" && len(said.calls()) == 0 {
		return message{}, found.Usage, errNothingSaid
	}
	return said, found.Usage, nil
}

func (m message) text() string {
	var text string
	if json.Unmarshal(m.Content, &text) == nil {
		return text
	}
	return ""
}

func (m message) calls() []toolCall {
	var calls []toolCall
	if json.Unmarshal(m.ToolCalls, &calls) == nil {
		return calls
	}
	return nil
}

func written(role, text string) message {
	content, _ := json.Marshal(text)
	return message{Role: role, Content: content}
}

func answered(callID, text string) message {
	result := written(toolRole, text)
	result.ToolCallID = callID
	return result
}

func offered(tools []briefing.Tool) []tool {
	made := make([]tool, len(tools))
	for i, one := range tools {
		made[i] = tool{Type: "function", Function: function{Name: one.Name, Description: one.Description, Parameters: one.Schema()}}
	}
	return made
}
