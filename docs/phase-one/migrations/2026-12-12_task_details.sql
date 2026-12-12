-- TASK-15: task details (reminder + subtasks). NOT applied yet: run it once in the Supabase SQL editor of the
-- shuuchuu project (ref jmplqgwojpnszvpslshd). Safe to run twice. Never run it on the old project atoudatskiysjenvmtvg.
--
-- Run it BEFORE signing in with a build that has TASK-15, or the first sync of `subtasks` fails with "unknown table".
--
-- tasks.remind_before   bigint NULL  minutes before the deadline (due_at) to show a desktop reminder; 0 = at the deadline; NULL = no reminder
-- public.subtasks       one level of steps under a task, same shape as goal_steps (user_id, synced_at, deleted_at, RLS)

alter table public.tasks add column if not exists remind_before bigint;

create table if not exists public.subtasks (
  id          text    not null,
  task_id     text    not null,
  title       text    not null,
  is_done     bigint  default 0,
  order_index bigint  default 0,
  created_at  text,
  updated_at  text,
  user_id     uuid    not null,
  synced_at   timestamptz,
  deleted_at  text,
  primary key (user_id, id)
);

alter table public.subtasks enable row level security;

drop policy if exists "own rows select" on public.subtasks;
drop policy if exists "own rows insert" on public.subtasks;
drop policy if exists "own rows update" on public.subtasks;
drop policy if exists "own rows delete" on public.subtasks;
create policy "own rows select" on public.subtasks for select using ((select auth.uid()) = user_id);
create policy "own rows insert" on public.subtasks for insert with check ((select auth.uid()) = user_id);
create policy "own rows update" on public.subtasks for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows delete" on public.subtasks for delete using ((select auth.uid()) = user_id);

create index if not exists subtasks_user_synced_idx on public.subtasks (user_id, synced_at);

drop trigger if exists set_synced_at on public.subtasks;
create trigger set_synced_at before insert or update on public.subtasks
  for each row execute function public.set_synced_at();

grant select, insert, update, delete on public.subtasks to authenticated;

-- The sync functions only accept the tables listed here (30 before, 31 now).
create or replace function public.sync_tables()
 returns text[]
 language sql
 immutable
 set search_path to ''
as $function$ select array['tasks','subtasks','task_completions','pomodoro_sessions','goals','goal_phases','goal_steps','goal_activity','events','rest_blocks','habits','habit_logs','notes','labels','note_labels','note_links','stickers','diary_entries','diary_vault','wellness_log','article_state','reward_ledger','reward_badges','reward_meta','app_meta','room_items','garden_plants','garden_items','garden_seeds','garden_land','garden_gifts'] $function$;

-- Check: both exist (expect remind_before, then 31).
select column_name from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'remind_before';
select array_length(public.sync_tables(), 1);
