package database

import (
	"database/sql"
	"errors"
	"net"
	"net/url"
	"strings"

	"github.com/go-sql-driver/mysql"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/stdlib"
	"modernc.org/sqlite"
	sqlite3 "modernc.org/sqlite/lib"
)

type Kind string

const (
	Postgres Kind = "postgres"
	MySQL    Kind = "mysql"
	SQLite   Kind = "sqlite"
)

const (
	Schema = "request_portal"

	mysqlPort        = "3306"
	mysqlDuplicate   = 1062
	mysqlKnownColumn = 1060
	postgresTaken    = "23505"
	sqliteOptions    = "?_pragma=busy_timeout(10000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)&_txlock=immediate&_time_format=sqlite"
	sqliteKnown      = "duplicate column name"
)

var ErrAddress = errors.New("the database address is not valid, it has to start with postgres://, mysql:// or sqlite:")

func kindOf(address string) (Kind, error) {
	scheme, _, _ := strings.Cut(address, ":")
	switch scheme {
	case "postgres", "postgresql":
		return Postgres, nil
	case "mysql", "mariadb":
		return MySQL, nil
	case "sqlite":
		return SQLite, nil
	}
	return "", ErrAddress
}

func connect(kind Kind, address string) (*sql.DB, error) {
	switch kind {
	case MySQL:
		source, err := mysqlSource(address)
		if err != nil {
			return nil, err
		}
		return sql.Open("mysql", source)
	case SQLite:
		file := strings.TrimPrefix(strings.TrimPrefix(address, "sqlite:"), "//")
		return sql.Open("sqlite", "file:"+file+sqliteOptions)
	default:
		config, err := pgx.ParseConfig(address)
		if err != nil {
			return nil, ErrAddress
		}
		config.RuntimeParams["search_path"] = Schema
		return stdlib.OpenDB(*config), nil
	}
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
	config.ParseTime = true
	config.ClientFoundRows = true
	config.Params = map[string]string{"sql_mode": "'ANSI_QUOTES,STRICT_TRANS_TABLES'", "time_zone": "'+00:00'"}
	return config.FormatDSN(), nil
}

func (k Kind) Lock() string {
	switch k {
	case Postgres:
		return " for update of r"
	case MySQL:
		return " for update"
	}
	return ""
}

func (k Kind) Upsert(keys string, columns ...string) string {
	start, value := " on conflict ("+keys+") do update set ", func(column string) string { return "excluded." + column }
	if k == MySQL {
		start, value = " on duplicate key update ", func(column string) string { return "values(" + column + ")" }
	}
	changes := make([]string, len(columns))
	for i, column := range columns {
		changes[i] = column + " = " + value(column)
	}
	return start + strings.Join(changes, ", ")
}

func IsTaken(err error) bool {
	var postgres *pgconn.PgError
	var other *mysql.MySQLError
	var file *sqlite.Error
	switch {
	case errors.As(err, &postgres):
		return postgres.Code == postgresTaken
	case errors.As(err, &other):
		return other.Number == mysqlDuplicate
	case errors.As(err, &file):
		return file.Code() == sqlite3.SQLITE_CONSTRAINT_UNIQUE || file.Code() == sqlite3.SQLITE_CONSTRAINT_PRIMARYKEY
	}
	return false
}

func isKnownColumn(err error) bool {
	var other *mysql.MySQLError
	return errors.As(err, &other) && other.Number == mysqlKnownColumn || strings.Contains(err.Error(), sqliteKnown)
}
