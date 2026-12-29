#!/usr/bin/env bash
# Checks schema.sql on a throwaway local Postgres, with stand-ins for Supabase's auth schema and roles.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; dir="$(mktemp -d)"; chmod 777 "$dir"; bin="$(ls -d /usr/lib/postgresql/*/bin | tail -1)"
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }
cp "$here/schema.sql" "$dir/schema.sql"; chmod 644 "$dir/schema.sql"
run "$bin/initdb -D $dir/pg -A trust >/dev/null && $bin/pg_ctl -D $dir/pg -o '-k $dir -h \"\" ' -l $dir/log -w start >/dev/null"
trap 'run "$bin/pg_ctl -D $dir/pg -m immediate stop >/dev/null"; rm -rf "$dir"' EXIT
cat > "$dir/t.sql" <<'SQL'
\set ON_ERROR_STOP on
\set QUIET on
create schema auth; create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon; create role authenticated; grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
\i schema.sql
\i schema.sql
create function pg_temp.ok(c boolean, what text) returns void language plpgsql as $$ begin if c is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
grant execute on function pg_temp.ok(boolean, text) to anon, authenticated;
select pg_temp.ok((select count(*) = 12 from pg_class c join pg_namespace n on n.oid = relnamespace where nspname = 'public' and relkind = 'r' and relrowsecurity), 'all 12 tables have row security on');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into set_logs (user_id, id, data, updated_at) values (auth.uid(), 's1', '{"kg":60}', '2026-01-02');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.ok((select count(*) = 0 from set_logs), 'B cannot read A''s sets');
update set_logs set data = '{"kg":1}', updated_at = '2027-01-01'; delete from set_logs;
insert into set_logs (user_id, id, data, updated_at) values (auth.uid(), 's1', '{"kg":99}', '2026-01-01');
do $$ begin insert into public.set_logs (user_id, id, data, updated_at) values ('00000000-0000-0000-0000-00000000000a', 'x', '{}', now()); raise exception 'FAILED: B wrote as A'; exception when insufficient_privilege then raise notice 'ok: B cannot write as A'; end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.ok((select data->>'kg' = '60' from set_logs where id = 's1'), 'A''s set is unchanged after B tried to edit and delete it');
insert into set_logs (user_id, id, data, updated_at) values (auth.uid(), 's1', '{"kg":50}', '2026-01-01') on conflict (user_id, id) do update set data = excluded.data, updated_at = excluded.updated_at;
select pg_temp.ok((select data->>'kg' = '60' from set_logs where id = 's1'), 'an older upload does not overwrite a newer row');
insert into set_logs (user_id, id, data, updated_at) values (auth.uid(), 's1', '{"kg":70}', '2026-01-03') on conflict (user_id, id) do update set data = excluded.data, updated_at = excluded.updated_at;
select pg_temp.ok((select data->>'kg' = '70' from set_logs where id = 's1'), 'a newer upload does');
set role anon; set request.jwt.claim.sub = '';
do $$ begin perform 1 from public.set_logs; raise exception 'FAILED: signed-out read worked'; exception when insufficient_privilege then raise notice 'ok: signed-out visitors cannot read anything'; end $$;
SQL
chmod 644 "$dir/t.sql"
run "cd $dir && $bin/psql -X -h $dir -d postgres -q -o /dev/null -f t.sql" 2>&1 | grep -E "ok:|FAILED|ERROR" | sed 's/.*NOTICE: *//'
[ "${PIPESTATUS[0]}" = 0 ]
