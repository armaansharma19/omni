-- Omni cloud database. Paste all of this into Supabase > SQL Editor > Run. Safe to run more than once.
-- Each table stores one row per item, owned by one user. Row-level security keeps every account to its own rows.
create or replace function public.omni_keep_latest() returns trigger language plpgsql set search_path = '' as $$
begin
  -- The latest change wins: ignore an upload that is older than what is stored.
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then return null; end if;
  new.server_at := clock_timestamp();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','injuries','restrictions','programs','workouts','set_logs','recommendations','pain_reports','body_metrics','daily_steps','exercise_states','custom_exercises'] loop
    execute format('create table if not exists public.%I (
      user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
      id text not null check (length(id) <= 200),
      data jsonb not null,
      updated_at timestamptz not null,
      deleted boolean not null default false,
      server_at timestamptz not null default clock_timestamp(),
      primary key (user_id, id))', t);
    execute format('create index if not exists %I on public.%I (user_id, server_at)', t || '_sync', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('drop trigger if exists keep_latest on public.%I', t);
    execute format('create trigger keep_latest before insert or update on public.%I for each row execute function public.omni_keep_latest()', t);
  end loop;
end $$;
