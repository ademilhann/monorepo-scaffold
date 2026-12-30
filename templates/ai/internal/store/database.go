package store

import (
	"context"
	"database/sql"
	_ "embed"
	"errors"
	"net"
	"net/url"
	"strings"

	"github.com/go-sql-driver/mysql"
	_ "github.com/jackc/pgx/v5/stdlib"
	_ "modernc.org/sqlite"

	"sf-ai/internal/request"
)

const (
	maxConnections = 3
	mysqlPort      = "3306"
	sqliteOptions  = "?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_txlock=immediate"
)

var ErrAddress = errors.New("DATABASE_URL has to start with postgres://, mysql:// or sqlite:")

var (
	//go:embed schema/postgres.sql
	postgresSchema string
	//go:embed schema/mysql.sql
	mysqlSchema string
	//go:embed schema/sqlite.sql
	sqliteSchema string
)

type engine struct {
	driver string
	source string
	schema string
	insert string
	list   string
}

const (
	insertNumbered = `insert into chat_message (conversation, author, body) values ($1, $2, $3)`
	insertPlain    = `insert into chat_message (conversation, author, body) values (?, ?, ?)`
	listNumbered   = `select author, body from chat_message where conversation = $1 order by id`
	listPlain      = `select author, body from chat_message where conversation = ? order by id`
)

func engineFor(address string) (engine, error) {
	scheme, rest, _ := strings.Cut(address, ":")
	switch scheme {
	case "postgres", "postgresql":
		return engine{driver: "pgx", source: address, schema: postgresSchema, insert: insertNumbered, list: listNumbered}, nil
	case "mysql", "mariadb":
		source, err := mysqlSource(address)
		return engine{driver: "mysql", source: source, schema: mysqlSchema, insert: insertPlain, list: listPlain}, err
	case "sqlite":
		return engine{driver: "sqlite", source: "file:" + strings.TrimPrefix(rest, "//") + sqliteOptions, schema: sqliteSchema, insert: insertPlain, list: listPlain}, nil
	}
	return engine{}, ErrAddress
}

func mysqlSource(address string) (string, error) {
	parsed, err := url.Parse(address)
	if err != nil {
		return "", ErrAddress
	}
	config := mysql.NewConfig()
	config.User = parsed.User.Username()
	config.Passwd, _ = parsed.User.Password()
	config.Net = "tcp"
	config.Addr = parsed.Host
	if parsed.Port() == "" {
		config.Addr = net.JoinHostPort(parsed.Hostname(), mysqlPort)
	}
	config.DBName = strings.TrimPrefix(parsed.Path, "/")
	config.TLSConfig = parsed.Query().Get("tls")
	return config.FormatDSN(), nil
}

type Database struct {
	pool   *sql.DB
	engine engine
}

func Open(ctx context.Context, address string) (*Database, error) {
	chosen, err := engineFor(address)
	if err != nil {
		return nil, err
	}
	pool, err := sql.Open(chosen.driver, chosen.source)
	if err != nil {
		return nil, err
	}
	pool.SetMaxOpenConns(maxConnections)
	if _, err := pool.ExecContext(ctx, chosen.schema); err != nil {
		return nil, errors.Join(err, pool.Close())
	}
	return &Database{pool: pool, engine: chosen}, nil
}

func (d *Database) Close() error {
	return d.pool.Close()
}

func (d *Database) Messages(ctx context.Context, conversation string) ([]request.Message, error) {
	rows, err := d.pool.QueryContext(ctx, d.engine.list, conversation)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var messages []request.Message
	for rows.Next() {
		var message request.Message
		if err := rows.Scan(&message.Role, &message.Text); err != nil {
			return nil, err
		}
		messages = append(messages, message)
	}
	return messages, rows.Err()
}

func (d *Database) Append(ctx context.Context, conversation string, messages ...request.Message) error {
	tx, err := d.pool.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	for _, message := range messages {
		if _, err := tx.ExecContext(ctx, d.engine.insert, conversation, message.Role, message.Text); err != nil {
			return errors.Join(err, tx.Rollback())
		}
	}
	return tx.Commit()
}
