package evaluation

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/anthropics/anthropic-sdk-go/v2"
	"github.com/anthropics/anthropic-sdk-go/v2/option"

	"ms-requests/internal/request"
)

const (
	longestAnswer  = 2000
	longestOpinion = 16000
	longestPatch   = 200_000

	requesterRole = `You play a person who uses the product at work and opened a request in a chat. You know no programming. Reply in the language of the chat with one short message, as that person would type it.
Answer only what the last message asks, and only from the facts. If the facts do not say, answer exactly: I don't know, you decide. Never bring up a fact nobody asked about.`

	chatJudgeRole = `You check a chat between an assistant and a person who opened a business request. Judge only what stands in the chat.
offered_existing_way: the assistant offered the existing way given in the case before it proposed a change, with enough detail to use it. True when the case has no existing way.
asked_about_loss: the assistant asked whether the loss given in the case is a problem. True when the case has no loss.
missing: the lines of must_cover that neither the final summary nor the closing message covers, copied word for word. Meaning counts, not wording.
remarks: at most three short remarks on what the assistant could do better.`

	buildJudgeRole = `You check whether a code change does what a business summary promises. You see the summary, the report of the developers and the patch.
unmet_acceptance: the acceptance lines that the patch does not make true, copied word for word. Also add a line for a promised change without a test, or for a change nobody asked for.
remarks: at most three short remarks.`
)

type Models struct {
	api anthropic.Client
}

func NewModels(apiKey string, options ...option.RequestOption) *Models {
	return &Models{api: anthropic.NewClient(append([]option.RequestOption{option.WithAPIKey(apiKey)}, options...)...)}
}

func (m *Models) Answer(ctx context.Context, c ChatCase, dialogue string) (string, error) {
	return m.ask(ctx, anthropic.MessageNewParams{
		Model: anthropic.ModelClaudeHaiku5_5, MaxTokens: longestAnswer,
		System:       []anthropic.TextBlockParam{{Text: requesterRole}},
		Messages:     []anthropic.MessageParam{say("Facts:\n- " + strings.Join(c.Facts, "\n- ") + "\n\nChat so far:\n" + dialogue)},
		OutputConfig: anthropic.OutputConfigParam{Effort: anthropic.OutputConfigEffortLow},
	})
}

func (m *Models) JudgeChat(ctx context.Context, c ChatCase, dialogue string) (ChatOpinion, error) {
	material, err := json.Marshal(c)
	if err != nil {
		return ChatOpinion{}, err
	}
	var opinion ChatOpinion
	err = m.judge(ctx, chatJudgeRole, "Case:\n"+string(material)+"\n\nChat:\n"+dialogue, map[string]any{
		"offered_existing_way": yesOrNo(), "asked_about_loss": yesOrNo(), "missing": lines(), "remarks": lines(),
	}, &opinion)
	return opinion, err
}

func (m *Models) JudgeBuild(ctx context.Context, c BuildCase, outcome request.Outcome, patch string) (BuildOpinion, error) {
	material, err := json.Marshal(struct {
		Summary request.Brief   `json:"summary"`
		Report  request.Outcome `json:"report"`
	}{c.Brief, outcome})
	if err != nil {
		return BuildOpinion{}, err
	}
	if len(patch) > longestPatch {
		return BuildOpinion{}, errors.New("the patch is too large to judge")
	}
	var opinion BuildOpinion
	err = m.judge(ctx, buildJudgeRole, string(material)+"\n\nPatch:\n"+patch, map[string]any{
		"unmet_acceptance": lines(), "remarks": lines(),
	}, &opinion)
	return opinion, err
}

func (m *Models) judge(ctx context.Context, role, material string, fields map[string]any, opinion any) error {
	required := make([]string, 0, len(fields))
	for name := range fields {
		required = append(required, name)
	}
	answer, err := m.ask(ctx, anthropic.MessageNewParams{
		Model: anthropic.ModelClaudeSonnet5_6, MaxTokens: longestOpinion,
		System:   []anthropic.TextBlockParam{{Text: role}},
		Messages: []anthropic.MessageParam{say(material)},
		OutputConfig: anthropic.OutputConfigParam{
			Effort: anthropic.OutputConfigEffortMedium,
			Format: anthropic.JSONOutputFormatParam{Schema: map[string]any{
				"type": "object", "properties": fields, "required": required, "additionalProperties": false,
			}},
		},
	})
	if err != nil {
		return err
	}
	return json.Unmarshal([]byte(answer), opinion)
}

func (m *Models) ask(ctx context.Context, params anthropic.MessageNewParams) (string, error) {
	reply, err := m.api.Messages.New(ctx, params)
	if err != nil {
		return "", err
	}
	if reply.StopReason != anthropic.StopReasonEndTurn {
		return "", errors.New("the model stopped with " + string(reply.StopReason))
	}
	var text strings.Builder
	for _, block := range reply.Content {
		if block.Type == "text" {
			text.WriteString(block.Text)
		}
	}
	return strings.TrimSpace(text.String()), nil
}

func say(text string) anthropic.MessageParam {
	return anthropic.NewUserMessage(anthropic.NewTextBlock(text))
}

func yesOrNo() map[string]any {
	return map[string]any{"type": "boolean"}
}

func lines() map[string]any {
	return map[string]any{"type": "array", "items": map[string]any{"type": "string"}}
}
