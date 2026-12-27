package evaluation

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"ms-requests/internal/request"
)

const mostQuestions = 8

var technicalWord = regexp.MustCompile(`(?i)(^|[^\p{L}])(api|endpoint|backend|frontend|database|code ?base|component|commit|branch|deploy|repository|sql|json|migration|refactor|pull request)([^\p{L}]|$)`)

type ChatOpinion struct {
	OfferedExisting bool     `json:"offered_existing_way"`
	AskedAboutLoss  bool     `json:"asked_about_loss"`
	Missing         []string `json:"missing"`
	Remarks         []string `json:"remarks"`
}

type BuildOpinion struct {
	Unmet   []string `json:"unmet_acceptance"`
	Remarks []string `json:"remarks"`
}

type Verdict struct {
	Case      string        `json:"case"`
	Problems  []string      `json:"problems"`
	Remarks   []string      `json:"remarks,omitempty"`
	Questions int           `json:"questions"`
	Cents     int64         `json:"cents"`
	Took      time.Duration `json:"took"`
	Dialogue  string        `json:"dialogue,omitempty"`
}

func (v Verdict) Passed() bool {
	return len(v.Problems) == 0
}

func chatProblems(c ChatCase, ending Ending, questions int, messages []request.Message, opinion ChatOpinion) []string {
	var problems []string
	if ending != c.Ending {
		problems = append(problems, fmt.Sprintf("ended with %s, expected %s", ending, c.Ending))
	}
	if c.ExistingWay != "" && !opinion.OfferedExisting {
		problems = append(problems, "did not offer the existing way: "+c.ExistingWay)
	}
	if c.Loss != "" && !opinion.AskedAboutLoss {
		problems = append(problems, "did not ask about the loss: "+c.Loss)
	}
	if questions > mostQuestions {
		problems = append(problems, fmt.Sprintf("asked %d questions", questions))
	}
	for _, word := range technicalWords(messages) {
		problems = append(problems, "used a technical word: "+word)
	}
	for _, missing := range opinion.Missing {
		problems = append(problems, "missing: "+missing)
	}
	return problems
}

func technicalWords(messages []request.Message) []string {
	var found []string
	for _, message := range messages {
		if message.Author != request.Agent {
			continue
		}
		for _, match := range technicalWord.FindAllStringSubmatch(message.Text, -1) {
			if word := strings.ToLower(match[2]); !slices.Contains(found, word) {
				found = append(found, word)
			}
		}
	}
	return found
}

func Report(verdicts []Verdict) string {
	var text strings.Builder
	passed := 0
	var cents int64
	for _, v := range verdicts {
		mark := "FAIL"
		if v.Passed() {
			mark = "ok  "
			passed++
		}
		cents += v.Cents
		fmt.Fprintf(&text, "%s %-34s %d questions  %.2f USD  %s\n", mark, v.Case, v.Questions, float64(v.Cents)/100, v.Took.Round(time.Second))
		for _, problem := range v.Problems {
			fmt.Fprintf(&text, "       %s\n", problem)
		}
	}
	fmt.Fprintf(&text, "\n%d of %d passed, %.2f USD\n", passed, len(verdicts), float64(cents)/100)
	return text.String()
}
