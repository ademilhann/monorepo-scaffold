create table if not exists app_user (
    id         integer primary key autoincrement,
    login      text        not null unique,
    name       text        not null,
    admin      boolean     not null default 0,
    disabled   boolean     not null default 0,
    password   text        not null,
    created_at datetime not null default current_timestamp
);

create table if not exists sign_in (
    token_hash text primary key,
    user_id    bigint      not null references app_user (id),
    expires_at datetime not null
);

create table if not exists invite (
    token_hash text primary key,
    name       text        not null,
    expires_at datetime not null,
    used_at    datetime
);

create table if not exists request (
    id           integer primary key autoincrement,
    owner_id     bigint      not null references app_user (id),
    title        text        not null,
    status       text        not null,
    session      text        not null default '',
    pending_call text        not null default '',
    working      boolean     not null default 0,
    outbox       text,
    seen         text,
    cursor_at    datetime not null,
    brief        text,
    outcome      text,
    pr_number    integer     not null default 0,
    pr_url       text        not null default '',
    stop_reason  text        not null default '',
    session_cost bigint      not null default 0,
    cost_cents   bigint      not null default 0,
    chat_cents   bigint      not null default 0,
    questions    integer     not null default 0,
    rounds       integer     not null default 0,
    reminders    integer     not null default 0,
    sent_at      datetime not null default '1970-01-01 00:00:00+00:00',
    created_at   datetime not null,
    approved_at  datetime,
    accepted_at  datetime,
    finished_at  datetime,
    moved_at datetime,
    spent_in text,
    ended_in text not null default '',
    follows_id bigint not null default 0,
    verdict text not null default ''
);

create index if not exists request_status_idx on request (status);

create table if not exists message (
    id         integer primary key autoincrement,
    request_id bigint      not null references request (id),
    author     text        not null,
    kind       text        not null,
    body       text        not null,
    payload    text,
    created_at datetime not null
);

create index if not exists message_request_idx on message (request_id, id);

create table if not exists spend (
    id         integer primary key autoincrement,
    request_id bigint      not null references request (id),
    cents      bigint      not null,
    spent_at   datetime not null
);

create index if not exists spend_time_idx on spend (spent_at);

create table if not exists agent_setup (
    name        text primary key,
    remote_id   text not null,
    fingerprint text not null
);

create table if not exists step (
    id         integer primary key autoincrement,
    request_id bigint      not null references request (id),
    kind       text        not null,
    detail     text        not null,
    done_at    datetime not null
);

create index if not exists step_request_idx on step (request_id, id);

create table if not exists result_file (
    request_id bigint not null references request (id),
    file_id    text   not null,
    content    blob  not null,
    primary key (request_id, file_id)
);

create table if not exists folder (
    id      integer primary key autoincrement,
    user_id bigint not null references app_user (id),
    name    text   not null,
    unique (user_id, name)
);

create table if not exists place (
    user_id    bigint  not null references app_user (id),
    request_id bigint  not null references request (id),
    folder_id  bigint references folder (id) on delete set null,
    archived   boolean not null default 0,
    primary key (user_id, request_id)
);

create table if not exists picture (
    id         text primary key,
    request_id bigint references request (id),
    type       text        not null,
    content    blob       not null,
    created_at datetime not null default current_timestamp,
    name text not null default ''
);

create table if not exists device (
    endpoint   text primary key,
    user_id    bigint      not null references app_user (id),
    "key"      text        not null,
    secret     text        not null,
    created_at datetime not null default current_timestamp
);

create table if not exists notice (
    user_id    bigint      not null references app_user (id),
    request_id bigint      not null,
    kind       text        not null,
    moment     datetime not null,
    reminder   boolean     not null,
    primary key (user_id, request_id, kind, moment, reminder)
);

create table if not exists notice_choice (
    user_id bigint  not null references app_user (id),
    kind    text    not null,
    wanted  boolean not null,
    primary key (user_id, kind)
);

create table if not exists secret_key (
    name  text primary key,
    value text not null
);

create table if not exists agent_session (
    id         text primary key,
    state      text     not null,
    changed_at datetime not null
);
