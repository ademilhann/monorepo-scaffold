package request

import (
	"context"
	"errors"
	"testing"
)

func TestServiceHidesARequestFromOtherUsers(t *testing.T) {
	s := newStage(t)
	id := s.open()
	stranger := Viewer{ID: 8}
	_, _, viewed := s.service.View(context.Background(), stranger, id)
	said := s.service.Say(context.Background(), stranger, id, Said{Text: "hello"})
	cancelled := s.service.Cancel(context.Background(), stranger, id)
	for _, err := range []error{viewed, said, cancelled} {
		if !errors.Is(err, ErrNotFound) {
			t.Fatalf("got %v", err)
		}
	}
	if _, _, err := s.service.View(context.Background(), Viewer{ID: 1, Admin: true}, id); err != nil {
		t.Fatal(err)
	}
}

func TestServiceOpensNothingOnceTheMonthIsSpent(t *testing.T) {
	s := newStage(t)
	s.store.spent = DefaultLimits().MonthCents
	if _, err := s.service.Open(context.Background(), s.owner, Opening{Said: Said{Text: "New request"}}); !errors.Is(err, ErrMonthSpent) {
		t.Fatalf("got %v", err)
	}
}

func TestServiceInterruptsTheSessionOfACancelledRequest(t *testing.T) {
	s := newStage(t)
	id := s.toBuilding()
	s.must(s.service.Cancel(context.Background(), s.owner, id))
	if len(s.agents.interrupted) != 1 || s.agents.interrupted[0] != "sesn_build" {
		t.Fatalf("interrupted %v", s.agents.interrupted)
	}
}

func TestServiceServesOnlyTheScreenshotsOfTheRequest(t *testing.T) {
	s := newStage(t)
	id := s.toResult()
	if _, err := s.service.Screenshot(context.Background(), s.owner, id, "file_a"); err != nil {
		t.Fatal(err)
	}
	s.agents.gone = true
	if picture, err := s.service.Screenshot(context.Background(), s.owner, id, "file_a"); err != nil || string(picture) != "content of file_a" {
		t.Fatalf("the screenshot is lost with the agents: %q %v", picture, err)
	}
	for _, fileID := range []string{"file_patch", "file_other", ""} {
		if _, err := s.service.Screenshot(context.Background(), s.owner, id, fileID); !errors.Is(err, ErrNotFound) {
			t.Fatalf("%q: got %v", fileID, err)
		}
	}
}

func TestTheUsualBuildTimeIsKnownOnlyAfterEnoughBuilds(t *testing.T) {
	s := newStage(t)
	s.store.builds = []int64{600, 1200}
	if usual, err := s.service.UsualBuild(context.Background()); err != nil || usual != 0 {
		t.Fatalf("got %d %v", usual, err)
	}
	s.store.builds = []int64{600, 1200, 9000}
	if usual, _ := s.service.UsualBuild(context.Background()); usual != 1200 {
		t.Fatalf("got %d", usual)
	}
}

func TestOnlyTheOwnerJudgesTheResult(t *testing.T) {
	s := newStage(t)
	id := s.toResult()
	s.must(s.service.Accept(context.Background(), s.owner, id))
	s.tick()
	s.repository.state = PullLive
	s.tick()
	if err := s.service.Judge(context.Background(), Viewer{ID: 1, Admin: true}, id, Worked); !errors.Is(err, ErrNotNow) {
		t.Errorf("the admin judged: %v", err)
	}
	s.must(s.service.Judge(context.Background(), s.owner, id, Worked))
	news, err := s.service.News(context.Background())
	if err != nil || len(news) != 1 || news[0].Title != "Customer filter" || news[0].Changes[0] != "The filter was added" {
		t.Errorf("news %+v %v", news, err)
	}
}
