create table if not exists chat_message (
    id           bigint       not null auto_increment primary key,
    conversation varchar(191) character set utf8mb4 collate utf8mb4_bin not null,
    author       varchar(20)  not null,
    body         mediumtext   character set utf8mb4 not null,
    created_at   datetime(6)  not null default current_timestamp(6),
    index chat_message_conversation_idx (conversation, id)
);
