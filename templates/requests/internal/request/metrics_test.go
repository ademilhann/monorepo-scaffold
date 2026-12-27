package request

import (
	"reflect"
	"testing"
	"time"
)

func TestMeasureSummarisesFinishedAndRunningRequests(t *testing.T) {
	at := func(minutes int) *time.Time {
		moment := time.Date(2026, 12, 26, 8, 0, 0, 0, time.UTC).Add(time.Duration(minutes) * time.Minute)
		return &moment
	}
	metrics := Measure([]*Request{
		{Status: Live, CostCents: 400, Questions: 4, ApprovedAt: at(0), AcceptedAt: at(60), FinishedAt: at(90)},
		{Status: Live, CostCents: 800, Questions: 6, Rounds: 1, ApprovedAt: at(0), AcceptedAt: at(100), FinishedAt: at(110)},
		{Status: Asking, Questions: 9},
	}, Load{MonthCents: 1500}, DefaultLimits())
	if len(metrics.ByStatus) != 2 || metrics.ByStatus[Live] != 2 || metrics.ByStatus[Asking] != 1 {
		t.Errorf("by status %v", metrics.ByStatus)
	}
	metrics.ByStatus, metrics.StageMinutes = nil, nil
	want := Metrics{
		MonthCents: 1500, MonthLimitCents: 18000, Finished: 2, MedianCents: 600, MedianQuestions: 5,
		AcceptedAtOnce: 1, Accepted: 2, MedianBuildMinute: 80, MedianLiveMinute: 20,
	}
	if !reflect.DeepEqual(metrics, want) {
		t.Errorf("got %+v, want %+v", metrics, want)
	}
}

func TestMeasureWithoutRequestsIsZero(t *testing.T) {
	if metrics := Measure(nil, Load{}, DefaultLimits()); metrics.MedianCents != 0 || metrics.Finished != 0 {
		t.Errorf("got %+v", metrics)
	}
}

func TestTheTrendAndThePeopleOfAMonth(t *testing.T) {
	month := func(number time.Month) time.Time { return time.Date(2026, number, 1, 0, 0, 0, 0, time.UTC) }
	done := month(time.November).Add(48 * time.Hour)
	requests := []*Request{
		{OwnerID: 1, OwnerName: "Grace", Status: Live, FinishedAt: &done, CreatedAt: done},
		{OwnerID: 2, OwnerName: "Henry", Status: Asking, CreatedAt: month(time.December).Add(time.Hour)},
	}
	spending := []Spending{
		{Month: month(time.November), OwnerID: 1, Owner: "Grace", Cents: 400},
		{Month: month(time.December), OwnerID: 1, Owner: "Grace", Cents: 50},
		{Month: month(time.December), OwnerID: 2, Owner: "Henry", Cents: 90},
	}
	trend := trendOf(requests, spending, month(time.December))
	if len(trend) != trendMonths || trend[0].Month != "2026-07" || trend[4] != (Month{"2026-11", 400, 1}) || trend[5] != (Month{"2026-12", 140, 0}) {
		t.Errorf("trend %+v", trend)
	}
	want := []Person{{"Henry", 90, 1}, {"Grace", 50, 0}}
	if people := peopleOf(requests, spending, month(time.December)); !reflect.DeepEqual(people, want) {
		t.Errorf("people %+v", people)
	}
}

func TestMeasureCountsStepsAndVerdicts(t *testing.T) {
	metrics := Measure([]*Request{
		{Status: Live, Verdict: Worked, SpentIn: map[Status]int64{Review: 600, Stopped: 60}},
		{Status: Live, Verdict: Failed, SpentIn: map[Status]int64{Review: 1200}},
	}, Load{}, DefaultLimits())
	if metrics.Worked != 1 || metrics.Judged != 2 || !reflect.DeepEqual(metrics.StageMinutes, map[Status]int64{Review: 15}) {
		t.Errorf("got %+v", metrics)
	}
}
