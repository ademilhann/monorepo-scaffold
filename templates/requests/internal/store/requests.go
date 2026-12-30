package store

import (
	"cmp"
	"context"
	"slices"
	"time"

	"sf-requests/internal/database"
	"sf-requests/internal/request"
)

const requestColumns = `r.id, r.owner_id, u.name, r.title, r.status, r.session, r.pending_call, r.working, r.outbox, r.seen, r.cursor_at,
	r.brief, r.outcome, r.pr_number, r.pr_url, r.stop_reason, r.session_cost, r.cost_cents, r.chat_cents, r.questions, r.rounds,
	r.reminders, r.sent_at, r.created_at, r.approved_at, r.accepted_at, r.finished_at, r.moved_at, r.spent_in,
	r.ended_in, r.follows_id, r.verdict`

const requestTables = ` from request r join app_user u on u.id = r.owner_id `

var epoch = time.Unix(0, 0)

const (
	shownSteps     = 400
	shownNews      = 50
	attachmentLife = 24 * time.Hour
)

type Requests struct {
	*Store
}

func scanRequest(scan func(...any) error) (*request.Request, error) {
	var r request.Request
	err := scan(&r.ID, &r.OwnerID, &r.OwnerName, &r.Title, &r.Status, &r.Session, &r.PendingCall, &r.Working, database.JSON(&r.Outbox), database.JSON(&r.Seen), &r.Cursor,
		database.JSON(&r.Brief), database.JSON(&r.Outcome), &r.PRNumber, &r.PRURL, &r.StopReason, &r.SessionCost, &r.CostCents, &r.ChatCents, &r.Questions, &r.Rounds,
		&r.Reminders, &r.SentAt, &r.CreatedAt, &r.ApprovedAt, &r.AcceptedAt, &r.FinishedAt, &r.MovedAt, database.JSON(&r.SpentIn),
		&r.EndedIn, &r.FollowsID, &r.Verdict)
	return &r, err
}

func find(ctx context.Context, db database.Session, id int64, lock string) (*request.Request, error) {
	r, err := scanRequest(db.QueryRow(ctx, `select `+requestColumns+requestTables+`where r.id = $1`+lock, id).Scan)
	if database.IsMissing(err) {
		return nil, request.ErrNotFound
	}
	return r, err
}

func (s Requests) Create(ctx context.Context, r *request.Request, change request.Change) error {
	return s.db.Transact(ctx, func(tx database.Session) error {
		id, err := tx.Insert(ctx, `insert into request (owner_id, title, status, cursor_at, created_at)
			values ($1, $2, $3, $4, $5)`, r.OwnerID, r.Title, r.Status, r.Cursor, r.CreatedAt)
		if err != nil {
			return err
		}
		r.ID = id
		if err := save(ctx, tx, r); err != nil {
			return err
		}
		return record(ctx, tx, r.ID, change)
	})
}

func (s Requests) Update(ctx context.Context, id int64, change func(*request.Request) (request.Change, error)) (*request.Request, error) {
	var updated *request.Request
	err := s.db.Transact(ctx, func(tx database.Session) error {
		r, err := find(ctx, tx, id, tx.Kind.Lock())
		if err != nil {
			return err
		}
		result, err := change(r)
		if err != nil {
			return err
		}
		if err := save(ctx, tx, r); err != nil {
			return err
		}
		updated = r
		return record(ctx, tx, r.ID, result)
	})
	return updated, err
}

func record(ctx context.Context, tx database.Session, id int64, change request.Change) error {
	if change.Spent > 0 {
		if _, err := tx.Exec(ctx, `insert into spend (request_id, cents, spent_at) values ($1, $2, $3)`, id, change.Spent, time.Now()); err != nil {
			return err
		}
	}
	if err := attach(ctx, tx, id, change.Attachments); err != nil {
		return err
	}
	if err := keepFiles(ctx, tx, id, change.Files); err != nil {
		return err
	}
	if err := addSteps(ctx, tx, id, change.Steps); err != nil {
		return err
	}
	return addMessages(ctx, tx, id, change.Messages)
}

func attach(ctx context.Context, tx database.Session, id int64, attachments []string) error {
	for _, attachment := range attachments {
		changed, err := tx.Exec(ctx, `update picture set request_id = $1 where id = $2 and request_id is null`, id, attachment)
		if err != nil {
			return err
		}
		if changed == 0 {
			return request.ErrAttachmentMissing
		}
	}
	return nil
}

func save(ctx context.Context, tx database.Session, r *request.Request) error {
	sentAt := r.SentAt
	if sentAt.IsZero() {
		sentAt = epoch
	}
	_, err := tx.Exec(ctx, `update request set title = $2, status = $3, session = $4, pending_call = $5, working = $6, outbox = $7,
		seen = $8, cursor_at = $9, brief = $10, outcome = $11, pr_number = $12, pr_url = $13, stop_reason = $14, session_cost = $15,
		cost_cents = $16, chat_cents = $17, questions = $18, rounds = $19, reminders = $20, sent_at = $21, approved_at = $22,
		accepted_at = $23, finished_at = $24, moved_at = $25, spent_in = $26, ended_in = $27, follows_id = $28, verdict = $29 where id = $1`,
		r.ID, r.Title, r.Status, r.Session, r.PendingCall, r.Working, database.JSON(r.Outbox), database.JSON(r.Seen), r.Cursor, database.JSON(r.Brief), database.JSON(r.Outcome), r.PRNumber, r.PRURL,
		r.StopReason, r.SessionCost, r.CostCents, r.ChatCents, r.Questions, r.Rounds, r.Reminders, sentAt, r.ApprovedAt,
		r.AcceptedAt, r.FinishedAt, r.MovedAt, database.JSON(r.SpentIn), r.EndedIn, r.FollowsID, r.Verdict)
	return err
}

func addMessages(ctx context.Context, tx database.Session, id int64, messages []request.Message) error {
	for _, message := range messages {
		if _, err := tx.Exec(ctx, `insert into message (request_id, author, kind, body, payload, created_at) values ($1, $2, $3, $4, $5, $6)`,
			id, message.Author, message.Kind, message.Text, database.JSON(message.Payload), message.CreatedAt); err != nil {
			return err
		}
	}
	return nil
}

func addSteps(ctx context.Context, tx database.Session, id int64, steps []request.Step) error {
	for _, step := range steps {
		if _, err := tx.Exec(ctx, `insert into step (request_id, kind, detail, done_at) values ($1, $2, $3, $4)`,
			id, step.Kind, step.Detail, step.At); err != nil {
			return err
		}
	}
	return nil
}

func keepFiles(ctx context.Context, tx database.Session, id int64, files []request.File) error {
	for _, file := range files {
		if _, err := tx.Exec(ctx, `insert into result_file (request_id, file_id, content) values ($1, $2, $3)`+
			tx.Kind.Upsert("request_id, file_id", "content"), id, file.ID, file.Content); err != nil {
			return err
		}
	}
	return nil
}

func (s Requests) File(ctx context.Context, id int64, fileID string) ([]byte, error) {
	var content []byte
	err := s.db.QueryRow(ctx, `select content from result_file where request_id = $1 and file_id = $2`, id, fileID).Scan(&content)
	if database.IsMissing(err) {
		return nil, request.ErrFileGone
	}
	return content, err
}

func (s Requests) Steps(ctx context.Context, id int64) ([]request.Step, error) {
	rows, err := s.db.Query(ctx, `select * from (select id, kind, detail, done_at from step where request_id = $1 order by id desc limit $2) latest
		order by id`, id, shownSteps)
	return database.Collect(rows, err, func(scan func(...any) error) (request.Step, error) {
		var step request.Step
		return step, scan(&step.ID, &step.Kind, &step.Detail, &step.At)
	})
}

func (s Requests) Find(ctx context.Context, id int64) (*request.Request, error) {
	return find(ctx, s.db.Session, id, "")
}

func (s Requests) List(ctx context.Context, ownerID int64) ([]*request.Request, error) {
	rows, err := s.db.Query(ctx, `select `+requestColumns+requestTables+`where $1 = 0 or r.owner_id = $1 order by r.id desc limit 500`, ownerID)
	return database.Collect(rows, err, scanRequest)
}

func (s Requests) Messages(ctx context.Context, id int64) ([]request.Message, error) {
	rows, err := s.db.Query(ctx, `select id, author, kind, body, payload, created_at from message where request_id = $1 order by id`, id)
	return database.Collect(rows, err, func(scan func(...any) error) (request.Message, error) {
		var message request.Message
		err := scan(&message.ID, &message.Author, &message.Kind, &message.Text, database.JSON(&message.Payload), &message.CreatedAt)
		return message, err
	})
}

func (s Requests) Active(ctx context.Context) ([]int64, error) {
	statuses := listed(request.Active)
	rows, err := s.db.Query(ctx, `select id from request where status in `+database.List(1, len(statuses))+` order by id`, statuses...)
	return database.Collect(rows, err, func(scan func(...any) error) (int64, error) {
		var id int64
		err := scan(&id)
		return id, err
	})
}

func (s Requests) Load(ctx context.Context, now time.Time) (request.Load, error) {
	var load request.Load
	err := s.db.QueryRow(ctx, `select (select count(*) from request where status = $1),
		(select coalesce(sum(cents), 0) from spend where spent_at >= $2)`,
		request.Review, monthOf(now)).Scan(&load.InReview, &load.MonthCents)
	return load, err
}

func (s Requests) Moved(ctx context.Context, since time.Time) ([]*request.Request, error) {
	statuses := listed(append([]request.Status{request.Stopped}, request.Active...))
	rows, err := s.db.Query(ctx, `select `+requestColumns+requestTables+`where r.moved_at > $1 or r.status in `+
		database.List(2, len(statuses))+` order by r.id`, append([]any{since}, statuses...)...)
	return database.Collect(rows, err, scanRequest)
}

func listed(statuses []request.Status) []any {
	values := make([]any, len(statuses))
	for i, status := range statuses {
		values[i] = status
	}
	return values
}

func monthOf(moment time.Time) time.Time {
	year, month, _ := moment.UTC().Date()
	return time.Date(year, month, 1, 0, 0, 0, 0, time.UTC)
}

func (s Requests) Released(ctx context.Context) ([]*request.Request, error) {
	rows, err := s.db.Query(ctx, `select `+requestColumns+requestTables+`where r.status = $1 order by r.finished_at desc limit $2`,
		request.Live, shownNews)
	return database.Collect(rows, err, scanRequest)
}

func (s Requests) BuildTimes(ctx context.Context) ([]int64, error) {
	rows, err := s.db.Query(ctx, `select spent_in from request where accepted_at is not null and spent_in is not null`)
	spent, err := database.Collect(rows, err, func(scan func(...any) error) (map[request.Status]int64, error) {
		var spentIn map[request.Status]int64
		err := scan(database.JSON(&spentIn))
		return spentIn, err
	})
	var times []int64
	for _, spentIn := range spent {
		if seconds, known := spentIn[request.Building]; known {
			times = append(times, seconds)
		}
	}
	return times, err
}

func (s Requests) Spending(ctx context.Context, since time.Time) ([]request.Spending, error) {
	rows, err := s.db.Query(ctx, `select p.spent_at, u.id, u.name, p.cents
		from spend p join request r on r.id = p.request_id join app_user u on u.id = r.owner_id
		where p.spent_at >= $1`, since)
	spent, err := database.Collect(rows, err, func(scan func(...any) error) (request.Spending, error) {
		var one request.Spending
		err := scan(&one.Month, &one.OwnerID, &one.Owner, &one.Cents)
		one.Month = monthOf(one.Month)
		return one, err
	})
	return perMonthAndOwner(spent), err
}

func perMonthAndOwner(spent []request.Spending) []request.Spending {
	slices.SortStableFunc(spent, func(one, other request.Spending) int {
		return cmp.Or(one.Month.Compare(other.Month), cmp.Compare(one.OwnerID, other.OwnerID))
	})
	var sums []request.Spending
	for _, one := range spent {
		if last := len(sums) - 1; last >= 0 && sums[last].OwnerID == one.OwnerID && sums[last].Month.Equal(one.Month) {
			sums[last].Cents += one.Cents
			continue
		}
		sums = append(sums, one)
	}
	return sums
}

func (s Requests) AddAttachment(ctx context.Context, attachment request.Attachment) error {
	now := time.Now()
	if _, err := s.db.Exec(ctx, `delete from picture where request_id is null and created_at < $1`, now.Add(-attachmentLife)); err != nil {
		return err
	}
	_, err := s.db.Exec(ctx, `insert into picture (id, name, type, content, created_at) values ($1, $2, $3, $4, $5)`,
		attachment.ID, attachment.Name, attachment.Type, attachment.Content, now)
	return err
}

func (s Requests) Attachment(ctx context.Context, id string) (request.Attachment, error) {
	attachment := request.Attachment{ID: id}
	err := s.db.QueryRow(ctx, `select coalesce(request_id, 0), name, type, content from picture where id = $1`, id).
		Scan(&attachment.RequestID, &attachment.Name, &attachment.Type, &attachment.Content)
	if database.IsMissing(err) {
		return request.Attachment{}, request.ErrAttachmentMissing
	}
	return attachment, err
}
