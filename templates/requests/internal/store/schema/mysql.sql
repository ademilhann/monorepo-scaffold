create table if not exists app_user (
    id bigint not null auto_increment primary key,
    login varchar(191) collate utf8mb4_bin not null unique,
    name mediumtext not null,
    admin boolean not null default false,
    disabled boolean not null default false,
    password mediumtext not null,
    created_at datetime(6) not null default current_timestamp(6)
) default character set utf8mb4;

create table if not exists sign_in (
    token_hash varchar(191) primary key,
    user_id bigint not null,
    expires_at datetime(6) not null,
    foreign key (user_id) references app_user (id)
) default character set utf8mb4;

create table if not exists invite (
    token_hash varchar(191) primary key,
    name mediumtext not null,
    expires_at datetime(6) not null,
    used_at datetime(6)
) default character set utf8mb4;

create table if not exists request (
    id bigint not null auto_increment primary key,
    owner_id bigint not null,
    title mediumtext not null,
    status varchar(20) not null,
    session varchar(191) not null default '',
    pending_call varchar(191) not null default '',
    working boolean not null default false,
    outbox json,
    seen json,
    cursor_at datetime(6) not null,
    brief json,
    outcome json,
    pr_number integer not null default 0,
    pr_url mediumtext not null default (''),
    stop_reason mediumtext not null default (''),
    session_cost bigint not null default 0,
    cost_cents bigint not null default 0,
    chat_cents bigint not null default 0,
    questions integer not null default 0,
    rounds integer not null default 0,
    reminders integer not null default 0,
    sent_at datetime(6) not null default '1970-01-01 00:00:00',
    created_at datetime(6) not null,
    approved_at datetime(6),
    accepted_at datetime(6),
    finished_at datetime(6),
    moved_at datetime(6),
    spent_in json,
    ended_in varchar(191) not null default '',
    follows_id bigint not null default 0,
    verdict varchar(191) not null default '',
    index request_status_idx (status),
    foreign key (owner_id) references app_user (id)
) default character set utf8mb4;

create table if not exists message (
    id bigint not null auto_increment primary key,
    request_id bigint not null,
    author mediumtext not null,
    kind varchar(40) not null,
    body mediumtext not null,
    payload json,
    created_at datetime(6) not null,
    index message_request_idx (request_id, id),
    foreign key (request_id) references request (id)
) default character set utf8mb4;

create table if not exists spend (
    id bigint not null auto_increment primary key,
    request_id bigint not null,
    cents bigint not null,
    spent_at datetime(6) not null,
    index spend_time_idx (spent_at),
    foreign key (request_id) references request (id)
) default character set utf8mb4;

create table if not exists agent_setup (
    name varchar(191) collate utf8mb4_bin primary key,
    remote_id mediumtext not null,
    fingerprint mediumtext not null
) default character set utf8mb4;

create table if not exists step (
    id bigint not null auto_increment primary key,
    request_id bigint not null,
    kind varchar(40) not null,
    detail mediumtext not null,
    done_at datetime(6) not null,
    index step_request_idx (request_id, id),
    foreign key (request_id) references request (id)
) default character set utf8mb4;

create table if not exists result_file (
    request_id bigint not null,
    file_id varchar(191) collate utf8mb4_bin not null,
    content longblob not null,
    primary key (request_id, file_id),
    foreign key (request_id) references request (id)
) default character set utf8mb4;

create table if not exists folder (
    id bigint not null auto_increment primary key,
    user_id bigint not null,
    name varchar(191) collate utf8mb4_bin not null,
    unique (user_id, name),
    foreign key (user_id) references app_user (id)
) default character set utf8mb4;

create table if not exists place (
    user_id bigint not null,
    request_id bigint not null,
    folder_id bigint,
    archived boolean not null default false,
    primary key (user_id, request_id),
    foreign key (user_id) references app_user (id),
    foreign key (request_id) references request (id),
    foreign key (folder_id) references folder (id) on delete set null
) default character set utf8mb4;

create table if not exists picture (
    id varchar(191) collate utf8mb4_bin primary key,
    request_id bigint,
    type mediumtext not null,
    content longblob not null,
    created_at datetime(6) not null default current_timestamp(6),
    name mediumtext not null default (''),
    foreign key (request_id) references request (id)
) default character set utf8mb4;

create table if not exists device (
    endpoint varchar(1000) character set ascii collate ascii_bin primary key,
    user_id bigint not null,
    "key" mediumtext not null,
    secret mediumtext not null,
    created_at datetime(6) not null default current_timestamp(6),
    foreign key (user_id) references app_user (id)
) default character set utf8mb4;

create table if not exists notice (
    user_id bigint not null,
    request_id bigint not null,
    kind varchar(40) not null,
    moment datetime(6) not null,
    reminder boolean not null,
    primary key (user_id, request_id, kind, moment, reminder),
    foreign key (user_id) references app_user (id)
) default character set utf8mb4;

create table if not exists notice_choice (
    user_id bigint not null,
    kind varchar(40) not null,
    wanted boolean not null,
    primary key (user_id, kind),
    foreign key (user_id) references app_user (id)
) default character set utf8mb4;

create table if not exists secret_key (
    name varchar(191) collate utf8mb4_bin primary key,
    value mediumtext not null
) default character set utf8mb4;

create table if not exists agent_session (
    id varchar(191) collate utf8mb4_bin primary key,
    state longtext not null,
    changed_at datetime(6) not null
) default character set utf8mb4;
