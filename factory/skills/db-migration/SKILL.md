---
name: db-migration
description: Rules for changing a production database schema without downtime or data loss. Use when adding or changing a table, a column, an entity or a data fix, or when choosing a migration tool.
---

# Database migration

An API starts without a database. When it gets one, add a migration tool (<!-- only: stack.kotlin -->Flyway for Kotlin, <!-- /only --><!-- only: stack.go, stack.ai, stack.requests -->goose for Go, <!-- /only --><!-- only: stack.node -->node-pg-migrate for Node.js, <!-- /only --><!-- only: stack.python -->Alembic for Python, <!-- /only -->or the one you know) and keep its files under `db/migration`,
which `ci.risk.critical` already marks as risky.

- The code that reads and writes tables lives in `infrastructure` of a slice, behind the port in `domain/repo`. A database
  entity never leaves it.
- Only a migration changes the schema. The application never creates tables on its own.
- An entity change and its migration are in the same pull request.
- A migration that was deployed is never edited. Write the next one.
- **The previous version must run on the new schema**, because a rollout runs both and a rollback goes back
  to it. Rename or remove in two releases: first add and write both, then remove once nothing reads the old one.
- The `migrations` step of a pull request looks for changes the old version cannot live with, and for edited migrations.
- A new `NOT NULL` column needs a default or a filled table first.
- An index on a large table is created without locking it.
- Add a `test-migration` target that runs every migration on an empty database and on a copy of the
  production schema. The release runs it when it exists.
- A migration that breaks the previous version is listed under `## Manual steps` as `[contract-migration]`.
  Such a release cannot be rolled back by putting the old image back.
