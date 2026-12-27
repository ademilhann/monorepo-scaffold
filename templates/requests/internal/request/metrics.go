package request

import (
	"cmp"
	"slices"
	"time"
)

const (
	trendMonths  = 6
	enoughBuilds = 3
	monthLayout  = "2006-01"

	secondsPerMinute = 60
)

type Month struct {
	Month    string `json:"month"`
	Cents    int64  `json:"cents"`
	Finished int    `json:"finished"`
}

type Person struct {
	Name     string `json:"name"`
	Cents    int64  `json:"cents"`
	Requests int    `json:"requests"`
}

type Metrics struct {
	ByStatus          map[Status]int `json:"byStatus"`
	MonthCents        int64          `json:"monthCents"`
	MonthLimitCents   int64          `json:"monthLimitCents"`
	Finished          int            `json:"finished"`
	MedianCents       int64          `json:"medianCents"`
	MedianQuestions   int64          `json:"medianQuestions"`
	AcceptedAtOnce    int            `json:"acceptedAtOnce"`
	Accepted          int            `json:"accepted"`
	MedianBuildMinute int64          `json:"medianBuildMinutes"`
	MedianLiveMinute  int64          `json:"medianLiveMinutes"`
	Worked            int            `json:"worked"`
	Judged            int            `json:"judged"`

	StageMinutes map[Status]int64 `json:"stageMinutes"`
	Months       []Month          `json:"months"`
	People       []Person         `json:"people"`
}

func Measure(requests []*Request, load Load, limits Limits) Metrics {
	metrics := Metrics{ByStatus: map[Status]int{}, MonthCents: load.MonthCents, MonthLimitCents: limits.MonthCents}
	var cents, questions, building, releasing []int64
	stages := map[Status][]int64{}
	for _, r := range requests {
		for stage, seconds := range r.SpentIn {
			stages[stage] = append(stages[stage], seconds/secondsPerMinute)
		}
		if r.Verdict != "" {
			metrics.Judged++
		}
		if r.Verdict == Worked {
			metrics.Worked++
		}
		metrics.ByStatus[r.Status]++
		if r.ApprovedAt != nil {
			questions = append(questions, int64(r.Questions))
		}
		if r.AcceptedAt != nil {
			metrics.Accepted++
			if r.Rounds == 0 {
				metrics.AcceptedAtOnce++
			}
			building = append(building, minutesBetween(r.ApprovedAt, r.AcceptedAt))
		}
		if r.Status == Live {
			metrics.Finished++
			cents = append(cents, r.CostCents)
			releasing = append(releasing, minutesBetween(r.AcceptedAt, r.FinishedAt))
		}
	}
	metrics.StageMinutes = map[Status]int64{}
	for _, stage := range Active {
		if spent := stages[stage]; len(spent) > 0 {
			metrics.StageMinutes[stage] = median(spent)
		}
	}
	metrics.MedianCents = median(cents)
	metrics.MedianQuestions = median(questions)
	metrics.MedianBuildMinute = median(building)
	metrics.MedianLiveMinute = median(releasing)
	return metrics
}

func monthOf(moment time.Time) time.Time {
	return time.Date(moment.Year(), moment.Month(), 1, 0, 0, 0, 0, time.UTC)
}

func trendOf(requests []*Request, spending []Spending, thisMonth time.Time) []Month {
	months := make([]Month, trendMonths)
	place := map[string]int{}
	for i := range months {
		months[i].Month = thisMonth.AddDate(0, i+1-trendMonths, 0).Format(monthLayout)
		place[months[i].Month] = i
	}
	for _, spent := range spending {
		if i, shown := place[spent.Month.Format(monthLayout)]; shown {
			months[i].Cents += spent.Cents
		}
	}
	for _, r := range requests {
		if r.Status != Live || r.FinishedAt == nil {
			continue
		}
		if i, shown := place[r.FinishedAt.UTC().Format(monthLayout)]; shown {
			months[i].Finished++
		}
	}
	return months
}

func peopleOf(requests []*Request, spending []Spending, thisMonth time.Time) []Person {
	people := map[int64]*Person{}
	person := func(id int64, name string) *Person {
		if people[id] == nil {
			people[id] = &Person{Name: name}
		}
		return people[id]
	}
	for _, r := range requests {
		if !r.CreatedAt.Before(thisMonth) {
			person(r.OwnerID, r.OwnerName).Requests++
		}
	}
	for _, spent := range spending {
		if spent.Month.Format(monthLayout) == thisMonth.Format(monthLayout) {
			person(spent.OwnerID, spent.Owner).Cents += spent.Cents
		}
	}
	list := make([]Person, 0, len(people))
	for _, one := range people {
		list = append(list, *one)
	}
	slices.SortFunc(list, func(a, b Person) int {
		return cmp.Or(cmp.Compare(b.Cents, a.Cents), cmp.Compare(a.Name, b.Name))
	})
	return list
}

func minutesBetween(from, to *time.Time) int64 {
	if from == nil || to == nil {
		return 0
	}
	return int64(to.Sub(*from).Minutes())
}

func median(values []int64) int64 {
	if len(values) == 0 {
		return 0
	}
	slices.Sort(values)
	middle := len(values) / 2
	if len(values)%2 == 1 {
		return values[middle]
	}
	return (values[middle-1] + values[middle]) / 2
}
