package request

import "time"

type StepKind string

const (
	StepPrepare StepKind = "prepare"
	StepRead    StepKind = "read"
	StepSearch  StepKind = "search"
	StepWrite   StepKind = "write"
	StepCheck   StepKind = "check"
	StepCommand StepKind = "command"
	StepReview  StepKind = "review"
	StepNote    StepKind = "note"
)

const maxStepDetail = 300

type Step struct {
	ID     int64     `json:"id"`
	Kind   StepKind  `json:"kind"`
	Detail string    `json:"detail,omitempty"`
	At     time.Time `json:"at"`
}

func (e Entry) step() (Step, bool) {
	switch {
	case e.Step != nil:
		return Step{Kind: e.Step.Kind, Detail: shorten(e.Step.Detail, maxStepDetail), At: e.At}, true
	case e.Call == nil && e.Text != "":
		return Step{Kind: StepNote, Detail: shorten(e.Text, maxStepDetail), At: e.At}, true
	}
	return Step{}, false
}

func withoutDetails(steps []Step) []Step {
	var plain []Step
	for _, step := range steps {
		if step.Kind == StepNote {
			continue
		}
		step.Detail = ""
		plain = append(plain, step)
	}
	return plain
}
