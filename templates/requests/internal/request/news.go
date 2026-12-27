package request

import "time"

type News struct {
	ID         int64      `json:"id"`
	Title      string     `json:"title"`
	Goal       string     `json:"goal,omitempty"`
	Changes    []string   `json:"changes"`
	HowToCheck []string   `json:"howToCheck"`
	ReleasedAt *time.Time `json:"releasedAt"`
}

func newsOf(r *Request) News {
	news := News{ID: r.ID, Title: r.Title, ReleasedAt: r.FinishedAt}
	if r.Brief != nil {
		news.Goal = r.Brief.Goal
	}
	if r.Outcome != nil {
		news.Changes, news.HowToCheck = r.Outcome.Summary, r.Outcome.HowToCheck
	}
	return news
}
