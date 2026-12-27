package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"ms-requests/internal/request"
)

const requestColumns = `r.id, r.owner_id, u.name, r.title, r.status, r.session, r.pending_call, r.working, r.outbox, r.seen, r.cursor_at,
	r.brief, r.outcome, r.pr_number, r.pr_url, r.stop_reason, r.session_cost, r.cost_cents, r.chat_cents, r.questions, r.rounds,
	r.reminders, r.sent_at, r.created_at, r.approved_at, r.accepted_at, r.finished_at, r.moved_at, r.spent_in,
	r.ended_in, r.follows_id, r.verdict`

const requestTables = ` from request r join app_user u on u.id = r.owner_id `

const (
	shownSteps     = 400
	shownNews      = 50
	attachmentLife = "1 day"
)

type Requests struct {
	*Store
}

func scanRequest(row pgx.CollectableRow) (*request.Request, error) {
	var r request.Request
	err := row.Scan(&r.ID, &r.OwnerID, &r.OwnerName, &r.Title, &r.Status, &r.Session, &r.PendingCall, &r.Working, &r.Outbox, &r.Seen, &r.Cursor,
		&r.Brief, &r.Outcome, &r.PRNumber, &r.PRURL, &r.StopReason, &r.SessionCost, &r.CostCents, &r.ChatCents, &r.Questions, &r.Rounds,
		&r.Reminders, &r.SentAt, &r.CreatedAt, &r.ApprovedAt, &r.AcceptedAt, &r.FinishedAt, &r.MovedAt, &r.SpentIn,
		&r.EndedIn, &r.FollowsID, &r.Verdict)
	return &r, err
}

func find(ctx context.Context, db interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, id int64, lock string) (*request.Request, error) {
	rows, err := db.Query(ctx, `select `+requestColumns+requestTables+`where r.id = $1`+lock, id)
	if err != nil {
		return nil, err
	}
	r, err := pgx.CollectExactlyOneRow(rows, scanRequest)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, request.ErrNotFound
	}
	return r, err
}

func (s Requests) Create(ctx context.Context, r *request.Request, change request.Change) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `insert into request (owner_id, title, status, cursor_at, created_at)
			values ($1, $2, $3, $4, $5) returning id`, r.OwnerID, r.Title, r.Status, r.Cursor, r.CreatedAt).Scan(&r.ID)
		if err != nil {
			return err
		}
		if err := save(ctx, tx, r); err != nil {
			return err
		}
		return record(ctx, tx, r.ID, change)
	})
}

func (s Requests) Update(ctx context.Context, id int64, change func(*request.Request) (request.Change, error)) (*request.Request, error) {
	var updated *request.Request
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		r, err := find(ctx, tx, id, ` for update of r`)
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

func record(ctx context.Context, tx pgx.Tx, id int64, change request.Change) error {
	if change.Spent > 0 {
		if _, err := tx.Exec(ctx, `insert into spend (request_id, cents, spent_at) values ($1, $2, now())`, id, change.Spent); err != nil {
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

func attach(ctx context.Context, tx pgx.Tx, id int64, attachments []string) error {
	if len(attachments) == 0 {
		return nil
	}
	result, err := tx.Exec(ctx, `update picture set request_id = $1 where id = any($2) and request_id is null`, id, attachments)
	if err == nil && result.RowsAffected() != int64(len(attachments)) {
		return request.ErrAttachmentMissing
	}
	return err
}

func save(ctx context.Context, tx pgx.Tx, r *request.Request) error {
	_, err := tx.Exec(ctx, `update request set title = $2, status = $3, session = $4, pending_call = $5, working = $6, outbox = $7,
		seen = $8, cursor_at = $9, brief = $10, outcome = $11, pr_number = $12, pr_url = $13, stop_reason = $14, session_cost = $15,
		cost_cents = $16, chat_cents = $17, questions = $18, rounds = $19, reminders = $20, sent_at = $21, approved_at = $22,
		accepted_at = $23, finished_at = $24, moved_at = $25, spent_in = $26, ended_in = $27, follows_id = $28, verdict = $29 where id = $1`,
		r.ID, r.Title, r.Status, r.Session, r.PendingCall, r.Working, r.Outbox, r.Seen, r.Cursor, r.Brief, r.Outcome, r.PRNumber, r.PRURL,
		r.StopReason, r.SessionCost, r.CostCents, r.ChatCents, r.Questions, r.Rounds, r.Reminders, r.SentAt, r.ApprovedAt,
		r.AcceptedAt, r.FinishedAt, r.MovedAt, r.SpentIn, r.EndedIn, r.FollowsID, r.Verdict)
	return err
}

func addMessages(ctx context.Context, tx pgx.Tx, id int64, messages []request.Message) error {
	for _, message := range messages {
		if _, err := tx.Exec(ctx, `insert into message (request_id, author, kind, body, payload, created_at) values ($1, $2, $3, $4, $5, $6)`,
			id, message.Author, message.Kind, message.Text, message.Payload, message.CreatedAt); err != nil {
			return err
		}
	}
	return nil
}

func addSteps(ctx context.Context, tx pgx.Tx, id int64, steps []request.Step) error {
	for _, step := range steps {
		if _, err := tx.Exec(ctx, `insert into step (request_id, kind, detail, done_at) values ($1, $2, $3, $4)`,
			id, step.Kind, step.Detail, step.At); err != nil {
			return err
		}
	}
	return nil
}

func keepFiles(ctx context.Context, tx pgx.Tx, id int64, files []request.File) error {
	for _, file := range files {
		if _, err := tx.Exec(ctx, `insert into result_file (request_id, file_id, content) values ($1, $2, $3)
			on conflict (request_id, file_id) do update set content = excluded.content`, id, file.ID, file.Content); err != nil {
			return err
		}
	}
	return nil
}

func (s Requests) File(ctx context.Context, id int64, fileID string) ([]byte, error) {
	var content []byte
	err := s.pool.QueryRow(ctx, `select content from result_file where request_id = $1 and file_id = $2`, id, fileID).Scan(&content)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, request.ErrFileGone
	}
	return content, err
}

func (s Requests) Steps(ctx context.Context, id int64) ([]request.Step, error) {
	rows, err := s.pool.Query(ctx, `select * from (select id, kind, detail, done_at from step where request_id = $1 order by id desc limit $2) latest
		order by id`, id, shownSteps)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[request.Step])
}

func (s Requests) Find(ctx context.Context, id int64) (*request.Request, error) {
	return find(ctx, s.pool, id, "")
}

func (s Requests) List(ctx context.Context, ownerID int64) ([]*request.Request, error) {
	rows, err := s.pool.Query(ctx, `select `+requestColumns+requestTables+`where $1 = 0 or r.owner_id = $1 order by r.id desc limit 500`, ownerID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanRequest)
}

func (s Requests) Messages(ctx context.Context, id int64) ([]request.Message, error) {
	rows, err := s.pool.Query(ctx, `select id, author, kind, body, payload, created_at from message where request_id = $1 order by id`, id)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (request.Message, error) {
		var message request.Message
		err := row.Scan(&message.ID, &message.Author, &message.Kind, &message.Text, &message.Payload, &message.CreatedAt)
		return message, err
	})
}

func (s Requests) Active(ctx context.Context) ([]int64, error) {
	rows, err := s.pool.Query(ctx, `select id from request where status = any($1) order by id`, request.Active)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

func (s Requests) Load(ctx context.Context, now time.Time) (request.Load, error) {
	var load request.Load
	err := s.pool.QueryRow(ctx, `select (select count(*) from request where status = $1),
		(select coalesce(sum(cents), 0) from spend where spent_at >= date_trunc('month', $2::timestamptz))`,
		request.Review, now).Scan(&load.InReview, &load.MonthCents)
	return load, err
}

func (s Requests) Moved(ctx context.Context, since time.Time) ([]*request.Request, error) {
	rows, err := s.pool.Query(ctx, `select `+requestColumns+requestTables+`where r.moved_at > $1 or r.status = any($2) order by r.id`,
		since, append([]request.Status{request.Stopped}, request.Active...))
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanRequest)
}

func (s Requests) Released(ctx context.Context) ([]*request.Request, error) {
	rows, err := s.pool.Query(ctx, `select `+requestColumns+requestTables+`where r.status = $1 order by r.finished_at desc limit $2`,
		request.Live, shownNews)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanRequest)
}

func (s Requests) BuildTimes(ctx context.Context) ([]int64, error) {
	rows, err := s.pool.Query(ctx, `select (spent_in ->> $1)::bigint from request where accepted_at is not null and spent_in ->> $1 is not null`,
		string(request.Building))
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

func (s Requests) Spending(ctx context.Context, since time.Time) ([]request.Spending, error) {
	rows, err := s.pool.Query(ctx, `select date_trunc('month', p.spent_at, 'UTC'), u.id, u.name, sum(p.cents)::bigint
		from spend p join request r on r.id = p.request_id join app_user u on u.id = r.owner_id
		where p.spent_at >= $1 group by 1, 2, 3 order by 1, 2`, since)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (request.Spending, error) {
		var spent request.Spending
		err := row.Scan(&spent.Month, &spent.OwnerID, &spent.Owner, &spent.Cents)
		spent.Month = spent.Month.UTC()
		return spent, err
	})
}

func (s Requests) AddAttachment(ctx context.Context, attachment request.Attachment) error {
	if _, err := s.pool.Exec(ctx, `delete from picture where request_id is null and created_at < now() - $1::interval`, attachmentLife); err != nil {
		return err
	}
	_, err := s.pool.Exec(ctx, `insert into picture (id, name, type, content) values ($1, $2, $3, $4)`, attachment.ID, attachment.Name, attachment.Type, attachment.Content)
	return err
}

func (s Requests) Attachment(ctx context.Context, id string) (request.Attachment, error) {
	attachment := request.Attachment{ID: id}
	err := s.pool.QueryRow(ctx, `select coalesce(request_id, 0), name, type, content from picture where id = $1`, id).
		Scan(&attachment.RequestID, &attachment.Name, &attachment.Type, &attachment.Content)
	if errors.Is(err, pgx.ErrNoRows) {
		return request.Attachment{}, request.ErrAttachmentMissing
	}
	return attachment, err
}
