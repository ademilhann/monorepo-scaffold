create table if not exists chat_message (
    id           integer primary key autoincrement,
    conversation text not null,
    author       text not null,
    body         text not null,
    created_at   text not null default current_timestamp
);

create index if not exists chat_message_conversation_idx on chat_message (conversation, id);
