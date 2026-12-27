create schema if not exists request_portal;
grant usage, create on schema request_portal to request_portal;

do $$
declare
    readable text;
begin
    select string_agg(n.nspname || '.' || c.relname, ', ')
    into readable
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p', 'v', 'm')
      and n.nspname not in ('request_portal', 'pg_catalog', 'information_schema')
      and n.nspname not like 'pg\_%'
      and not exists (select from pg_depend d where d.objid = c.oid and d.deptype = 'e')
      and has_schema_privilege('request_portal', n.oid, 'usage')
      and has_table_privilege('request_portal', c.oid, 'select');
    if readable is not null then
        raise exception 'the user request_portal can read tables that are not its own: %', left(readable, 500);
    end if;
end
$$;
