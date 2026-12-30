create table if not exists chat_message (
    id           bigint generated always as identity primary key,
    conversation text        not null,
    author       text        not null,
    body         text        not null,
    created_at   timestamptz not null default now()
);

create index if not exists chat_message_conversation_idx on chat_message (conversation, id);
