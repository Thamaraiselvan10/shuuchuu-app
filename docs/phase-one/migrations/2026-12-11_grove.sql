-- SOC-1: Grove (friends, habit buddies, shared goals). NOT applied yet. Run once in the Supabase SQL editor of
-- project jmplqgwojpnszvpslshd. Never on atoudatskiysjenvmtvg. Safe to run twice (every statement is idempotent).
-- Brief: docs/phase-one/briefs/friends.md Section 8. Owner steps: docs/phase-one/SUPABASE_SETUP.md "Grove (SOC-1)".
-- Rules: RLS on every table; anon has no access; people write across users only through the SECURITY DEFINER
-- functions below (each with set search_path = '' and auth.uid()); row aliases never reuse a column name.
-- Needs pgcrypto in schema "extensions" (Supabase default). Pre-check: select extensions.gen_random_bytes(1);

-- 0. Personal sync: the link from my habit to a shared habit travels with my own habits row.
alter table public.habits add column if not exists shared_habit_id text;

-- 1. People ------------------------------------------------------------------------------------------
create table if not exists public.social_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar text check (avatar is null
    or avatar ~ '^(mascot:[a-z0-9-]{1,24}|initials:[A-Za-z]{1,12})$'
    or (avatar like 'data:image/webp;base64,%' and octet_length(avatar) <= 60000)),
  about text check (about is null or char_length(about) <= 140),
  approve_followers boolean not null default true,
  findable boolean not null default true,
  leaves_from text not null default 'grove' check (leaves_from in ('grove', 'off')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.social_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$'),   -- Crockford base32, shown as SHU-XXXX-XXXX
  rotated_at timestamptz not null default now()
);

create table if not exists public.social_follows (
  follower uuid not null references auth.users(id) on delete cascade,
  followee uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (follower, followee),
  check (follower <> followee)
);
create index if not exists social_follows_followee on public.social_follows (followee, status);

create table if not exists public.social_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index if not exists social_blocks_blocked on public.social_blocks (blocked);

create table if not exists public.social_snapshots (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (octet_length(data::text) <= 8000),
  updated_at timestamptz not null default now()
);

create table if not exists public.social_leaves (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  target_kind text not null check (target_kind in ('checkin', 'step', 'milestone', 'goal', 'streak', 'profile')),
  target_id text not null check (char_length(target_id) <= 80),
  word text not null check (word in ('nice', 'keep_going', 'proud', 'with_you')),
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  unique (from_user, to_user, target_kind, target_id),
  check (from_user <> to_user)
);
create index if not exists social_leaves_to on public.social_leaves (to_user, created_at desc);

create table if not exists public.social_rate (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  at timestamptz not null default now()
);
create index if not exists social_rate_lookup on public.social_rate (user_id, action, at);

-- 2. Shared goals and habit buddies ---------------------------------------------------------------------
create table if not exists public.shared_items (
  id text primary key check (char_length(id) between 8 and 64),
  kind text not null check (kind in ('goal', 'habit')),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  data jsonb not null default '{}'::jsonb check (octet_length(data::text) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,                       -- owner stopped sharing / last member left
  synced_at timestamptz not null default now()
);

create table if not exists public.shared_members (
  item_id text not null references public.shared_items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  status text not null default 'invited' check (status in ('invited', 'active', 'declined', 'left', 'removed')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  joined_at timestamptz,
  updated_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  primary key (item_id, user_id)
);
create index if not exists shared_members_user on public.shared_members (user_id, status);
create index if not exists shared_members_sync on public.shared_members (item_id, synced_at);

create table if not exists public.shared_goal_phases (
  id text primary key check (char_length(id) <= 64),
  item_id text not null references public.shared_items(id) on delete cascade,
  title text not null check (char_length(title) <= 200),
  description text check (description is null or char_length(description) <= 2000),
  start_date text, deadline text, status text check (status is null or char_length(status) <= 20),
  order_index bigint, is_completed smallint not null default 0 check (is_completed in (0, 1)),
  completion_comment text check (completion_comment is null or char_length(completion_comment) <= 500),
  created_at text,
  updated_at timestamptz not null, updated_by uuid, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);
create index if not exists shared_goal_phases_sync on public.shared_goal_phases (item_id, synced_at);

create table if not exists public.shared_goal_steps (
  id text primary key check (char_length(id) <= 64),
  item_id text not null references public.shared_items(id) on delete cascade,
  phase_id text,
  title text not null check (char_length(title) <= 200),
  done smallint not null default 0 check (done in (0, 1)),
  done_at text, done_by uuid,
  estimate_minutes bigint, due_at text, assignee_id uuid, order_index bigint,
  created_at text,
  updated_at timestamptz not null, updated_by uuid, deleted_at timestamptz,
  synced_at timestamptz not null default now()
);
create index if not exists shared_goal_steps_sync on public.shared_goal_steps (item_id, synced_at);

create table if not exists public.shared_goal_activity (
  id text primary key check (char_length(id) <= 64),
  item_id text not null references public.shared_items(id) on delete cascade,
  actor_id uuid not null,
  type text not null check (char_length(type) <= 40),
  payload jsonb not null default '{}'::jsonb check (octet_length(payload::text) <= 2000),
  created_at text,
  synced_at timestamptz not null default now()
);
create index if not exists shared_goal_activity_sync on public.shared_goal_activity (item_id, synced_at);

create table if not exists public.shared_habit_checkins (
  item_id text not null references public.shared_items(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('done', 'more', 'rest')),
  updated_at timestamptz not null, deleted_at timestamptz,
  synced_at timestamptz not null default now(),
  primary key (item_id, user_id, day)
);
create index if not exists shared_habit_checkins_sync on public.shared_habit_checkins (item_id, synced_at);

-- synced_at is stamped by the server (pull cursors read it)
create or replace function public.shared_stamp() returns trigger language plpgsql set search_path = '' as $$
begin new.synced_at := now(); return new; end $$;
do $$ declare t text; begin
  foreach t in array array['shared_items','shared_members','shared_goal_phases','shared_goal_steps',
                           'shared_goal_activity','shared_habit_checkins'] loop
    execute format('drop trigger if exists shared_stamp on public.%I', t);
    execute format('create trigger shared_stamp before insert or update on public.%I for each row execute function public.shared_stamp()', t);
  end loop;
end $$;

-- 3. Helpers (security definer so RLS policies can use them without recursion) ---------------------------
create or replace function public.social_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.social_blocks sb
                 where (sb.blocker = a and sb.blocked = b) or (sb.blocker = b and sb.blocked = a)) $$;

create or replace function public.social_mutual(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.social_follows f1 where f1.follower = a and f1.followee = b and f1.status = 'accepted')
     and exists (select 1 from public.social_follows f2 where f2.follower = b and f2.followee = a and f2.status = 'accepted') $$;

create or replace function public.shared_status_of(p_item text, p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select sm.status from public.shared_members sm where sm.item_id = p_item and sm.user_id = p_user $$;

create or replace function public.shared_is_member(p_item text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.shared_status_of(p_item, auth.uid()) = 'active', false) $$;

create or replace function public.social_can_see_card(p_target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_target = auth.uid() or (
    not public.social_blocked(auth.uid(), p_target) and (
      exists (select 1 from public.social_follows sf
              where (sf.follower = auth.uid() and sf.followee = p_target)
                 or (sf.follower = p_target and sf.followee = auth.uid()))
      or exists (select 1 from public.shared_members mine
                 join public.shared_members theirs on theirs.item_id = mine.item_id
                 where mine.user_id = auth.uid() and theirs.user_id = p_target
                   and mine.status in ('active', 'invited') and theirs.status in ('active', 'invited')))) $$;

create or replace function public.social_can_see_snapshot(p_target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_target = auth.uid() or (
    not public.social_blocked(auth.uid(), p_target)
    and exists (select 1 from public.social_follows sf
                where sf.follower = auth.uid() and sf.followee = p_target and sf.status = 'accepted')) $$;

-- Internal: a person's card with no checks. Only called from other definer functions (not granted).
create or replace function public.social_card(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('userId', sp.user_id, 'name', sp.display_name, 'avatar', sp.avatar, 'about', sp.about)
  from public.social_profiles sp where sp.user_id = p_user $$;

create or replace function public.social_rate_ok(p_action text, p_max integer, p_window interval) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  delete from public.social_rate sr where sr.user_id = me and sr.at < now() - interval '2 days';
  if (select count(*) from public.social_rate sr where sr.user_id = me and sr.action = p_action and sr.at > now() - p_window) >= p_max then
    return false;
  end if;
  insert into public.social_rate (user_id, action) values (me, p_action);
  return true;
end $$;

create or replace function public.social_new_code() returns text
language plpgsql volatile set search_path = '' as $$
declare alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; b bytea := extensions.gen_random_bytes(8); c text := ''; i int;
begin
  for i in 0..7 loop c := c || substr(alphabet, (get_byte(b, i) % 32) + 1, 1); end loop;   -- 256 % 32 = 0: uniform
  return c;
end $$;

-- 4. Row Level Security ---------------------------------------------------------------------------------
alter table public.social_profiles enable row level security;
alter table public.social_codes enable row level security;
alter table public.social_follows enable row level security;
alter table public.social_blocks enable row level security;
alter table public.social_snapshots enable row level security;
alter table public.social_leaves enable row level security;
alter table public.social_rate enable row level security;            -- no policies: functions only
alter table public.shared_items enable row level security;
alter table public.shared_members enable row level security;
alter table public.shared_goal_phases enable row level security;
alter table public.shared_goal_steps enable row level security;
alter table public.shared_goal_activity enable row level security;
alter table public.shared_habit_checkins enable row level security;

drop policy if exists profiles_read on public.social_profiles;
create policy profiles_read on public.social_profiles for select to authenticated using (public.social_can_see_card(user_id));
drop policy if exists profiles_insert on public.social_profiles;
create policy profiles_insert on public.social_profiles for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists profiles_update on public.social_profiles;
create policy profiles_update on public.social_profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists profiles_delete on public.social_profiles;
create policy profiles_delete on public.social_profiles for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists codes_read on public.social_codes;
create policy codes_read on public.social_codes for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists follows_read on public.social_follows;
create policy follows_read on public.social_follows for select to authenticated using ((select auth.uid()) in (follower, followee));
drop policy if exists follows_delete on public.social_follows;      -- stop growing with / remove from your grove
create policy follows_delete on public.social_follows for delete to authenticated using ((select auth.uid()) in (follower, followee));

drop policy if exists blocks_read on public.social_blocks;          -- the blocked person never sees the row
create policy blocks_read on public.social_blocks for select to authenticated using (blocker = (select auth.uid()));
drop policy if exists blocks_delete on public.social_blocks;        -- unblock
create policy blocks_delete on public.social_blocks for delete to authenticated using (blocker = (select auth.uid()));

drop policy if exists snapshots_read on public.social_snapshots;
create policy snapshots_read on public.social_snapshots for select to authenticated using (public.social_can_see_snapshot(user_id));
drop policy if exists snapshots_insert on public.social_snapshots;
create policy snapshots_insert on public.social_snapshots for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists snapshots_update on public.social_snapshots;
create policy snapshots_update on public.social_snapshots for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists snapshots_delete on public.social_snapshots;
create policy snapshots_delete on public.social_snapshots for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists leaves_read on public.social_leaves;
create policy leaves_read on public.social_leaves for select to authenticated using ((select auth.uid()) in (from_user, to_user));
drop policy if exists leaves_seen on public.social_leaves;
create policy leaves_seen on public.social_leaves for update to authenticated using (to_user = (select auth.uid())) with check (to_user = (select auth.uid()));
drop policy if exists leaves_delete on public.social_leaves;
create policy leaves_delete on public.social_leaves for delete to authenticated using ((select auth.uid()) in (from_user, to_user));
revoke update on public.social_leaves from authenticated;
grant update (seen_at) on public.social_leaves to authenticated;     -- only "seen" can change

drop policy if exists items_read on public.shared_items;
create policy items_read on public.shared_items for select to authenticated
  using (public.shared_status_of(id, (select auth.uid())) in ('active', 'invited'));
drop policy if exists members_read on public.shared_members;
create policy members_read on public.shared_members for select to authenticated
  using (user_id = (select auth.uid()) or public.shared_is_member(item_id));
drop policy if exists phases_read on public.shared_goal_phases;
create policy phases_read on public.shared_goal_phases for select to authenticated using (public.shared_is_member(item_id));
drop policy if exists steps_read on public.shared_goal_steps;
create policy steps_read on public.shared_goal_steps for select to authenticated using (public.shared_is_member(item_id));
drop policy if exists activity_read on public.shared_goal_activity;
create policy activity_read on public.shared_goal_activity for select to authenticated using (public.shared_is_member(item_id));
drop policy if exists checkins_read on public.shared_habit_checkins;
create policy checkins_read on public.shared_habit_checkins for select to authenticated using (public.shared_is_member(item_id));
-- All writes to follows, blocks, codes, leaves (insert), shared_* go through the functions below.

revoke all on public.social_profiles, public.social_codes, public.social_follows, public.social_blocks,
  public.social_snapshots, public.social_leaves, public.social_rate, public.shared_items, public.shared_members,
  public.shared_goal_phases, public.shared_goal_steps, public.shared_goal_activity, public.shared_habit_checkins from anon;

-- Table privileges (RLS is the gate, this is the second lock): clients may read, and delete only what a policy allows.
revoke insert, update, delete, truncate, references, trigger on
  public.social_codes, public.shared_items, public.shared_members, public.shared_goal_phases, public.shared_goal_steps,
  public.shared_goal_activity, public.shared_habit_checkins from authenticated;
revoke insert, update, truncate, references, trigger on public.social_follows, public.social_blocks from authenticated;
revoke insert, truncate, references, trigger on public.social_leaves from authenticated;
revoke all on public.social_rate from authenticated;
revoke truncate, references, trigger on public.social_profiles, public.social_snapshots from authenticated;

-- 5. Functions (RPC) ------------------------------------------------------------------------------------
create or replace function public.social_ensure_me(p_name text, p_avatar text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c text; tries int := 0;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  insert into public.social_profiles (user_id, display_name, avatar)
    values (me, left(coalesce(nullif(btrim(p_name), ''), 'Friend'), 40), p_avatar)
    on conflict (user_id) do nothing;
  loop
    select sc.code into c from public.social_codes sc where sc.user_id = me;
    exit when c is not null;
    tries := tries + 1;
    if tries > 6 then raise exception 'code_failed'; end if;
    begin
      insert into public.social_codes (user_id, code) values (me, public.social_new_code());
    exception when unique_violation then null;   -- code clash or a parallel call: loop again
    end;
  end loop;
  return jsonb_build_object('code', c);
end $$;

create or replace function public.social_rotate_code() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c text; tries int := 0;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not public.social_rate_ok('rotate', 5, interval '1 day') then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  loop
    tries := tries + 1;
    if tries > 6 then raise exception 'code_failed'; end if;
    begin
      c := public.social_new_code();
      update public.social_codes sc set code = c, rotated_at = now() where sc.user_id = me;
      if not found then raise exception 'needs_profile' using errcode = 'P0001'; end if;
      exit;
    exception when unique_violation then null;
    end;
  end loop;
  return jsonb_build_object('code', c);
end $$;

create or replace function public.social_find_by_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')); target uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if length(c) = 11 and left(c, 3) = 'SHU' then c := substr(c, 4); end if;
  c := translate(c, 'OIL', '011');
  if length(c) <> 8 then return null; end if;
  if not public.social_rate_ok('find', 20, interval '1 hour') then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  select sc.user_id into target from public.social_codes sc
    join public.social_profiles sp on sp.user_id = sc.user_id
    where sc.code = c and sp.findable;
  if target is null or target = me or public.social_blocked(me, target) then return null; end if;
  return public.social_card(target) - 'about' || jsonb_build_object('relation',
    coalesce((select sf.status from public.social_follows sf where sf.follower = me and sf.followee = target), 'none'));
end $$;

create or replace function public.social_request_follow(p_target uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); approve boolean; st text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_target is null or p_target = me then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.social_profiles sp where sp.user_id = me) then raise exception 'needs_profile' using errcode = 'P0001'; end if;
  select sp.approve_followers into approve from public.social_profiles sp where sp.user_id = p_target;
  if approve is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  if public.social_blocked(me, p_target) then return 'pending'; end if;          -- never reveal a block
  if not public.social_rate_ok('follow', 50, interval '1 day') then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  if (select count(*) from public.social_follows sf where sf.follower = me) >= 500 then raise exception 'limit' using errcode = 'P0001'; end if;
  st := case when approve then 'pending' else 'accepted' end;
  insert into public.social_follows (follower, followee, status, accepted_at)
    values (me, p_target, st, case when st = 'accepted' then now() end)
    on conflict (follower, followee) do nothing;
  return (select sf.status from public.social_follows sf where sf.follower = me and sf.followee = p_target);
end $$;

create or replace function public.social_respond_follow(p_follower uuid, p_accept boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_accept then
    update public.social_follows sf set status = 'accepted', accepted_at = now()
      where sf.follower = p_follower and sf.followee = me and sf.status = 'pending';
  else
    delete from public.social_follows sf where sf.follower = p_follower and sf.followee = me and sf.status = 'pending';
  end if;
  return found;
end $$;

create or replace function public.social_block(p_target uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_target is null or p_target = me then return false; end if;
  insert into public.social_blocks (blocker, blocked) values (me, p_target) on conflict do nothing;
  delete from public.social_follows sf where (sf.follower = me and sf.followee = p_target) or (sf.follower = p_target and sf.followee = me);
  delete from public.social_leaves sl where (sl.from_user = me and sl.to_user = p_target) or (sl.from_user = p_target and sl.to_user = me);
  update public.shared_members sm set status = 'declined', updated_at = now()
    where sm.status = 'invited' and ((sm.user_id = me and sm.invited_by = p_target) or (sm.user_id = p_target and sm.invited_by = me));
  return true;   -- shared items both are active in are kept; the app offers "Leave it too?"
end $$;

create or replace function public.social_send_leaf(p_to uuid, p_kind text, p_target text, p_word text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_to is null or p_to = me or public.social_blocked(me, p_to) then return false; end if;
  if not (exists (select 1 from public.social_follows sf where sf.status = 'accepted'
                    and ((sf.follower = me and sf.followee = p_to) or (sf.follower = p_to and sf.followee = me)))
          or exists (select 1 from public.shared_members mine join public.shared_members theirs on theirs.item_id = mine.item_id
                     where mine.user_id = me and theirs.user_id = p_to and mine.status = 'active' and theirs.status = 'active')) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if (select sp.leaves_from from public.social_profiles sp where sp.user_id = p_to) is distinct from 'grove' then return false; end if;
  if not public.social_rate_ok('leaf', 40, interval '1 day') then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  insert into public.social_leaves (from_user, to_user, target_kind, target_id, word)
    values (me, p_to, p_kind, p_target, p_word) on conflict do nothing;
  return found;
end $$;

create or replace function public.social_grove() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'following', coalesce((select jsonb_agg(public.social_card(sf.followee) || jsonb_build_object('status', sf.status,
        'snapshot', case when sf.status = 'accepted' then (select ss.data from public.social_snapshots ss where ss.user_id = sf.followee) end)
        order by sf.created_at desc)
      from public.social_follows sf where sf.follower = me and not public.social_blocked(me, sf.followee)), '[]'::jsonb),
    'followers', coalesce((select jsonb_agg(public.social_card(sf.follower) || jsonb_build_object('since', sf.accepted_at) order by sf.accepted_at desc)
      from public.social_follows sf where sf.followee = me and sf.status = 'accepted' and not public.social_blocked(me, sf.follower)), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(public.social_card(sf.follower) || jsonb_build_object('at', sf.created_at) order by sf.created_at desc)
      from public.social_follows sf where sf.followee = me and sf.status = 'pending' and not public.social_blocked(me, sf.follower)), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(public.social_card(sb.blocked)) from public.social_blocks sb where sb.blocker = me), '[]'::jsonb));
end $$;

create or replace function public.social_person(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not public.social_can_see_card(p_user) then return null; end if;
  return public.social_card(p_user) || jsonb_build_object(
    'iFollow', (select sf.status from public.social_follows sf where sf.follower = me and sf.followee = p_user),
    'followsMe', exists (select 1 from public.social_follows sf where sf.follower = p_user and sf.followee = me and sf.status = 'accepted'),
    'snapshot', case when public.social_can_see_snapshot(p_user) then (select ss.data from public.social_snapshots ss where ss.user_id = p_user) end,
    'shared', coalesce((select jsonb_agg(jsonb_build_object('id', si.id, 'kind', si.kind, 'title', si.title))
       from public.shared_items si
       join public.shared_members mine on mine.item_id = si.id and mine.user_id = me and mine.status = 'active'
       join public.shared_members theirs on theirs.item_id = si.id and theirs.user_id = p_user and theirs.status = 'active'
       where si.deleted_at is null), '[]'::jsonb));
end $$;

create or replace function public.social_inbox(p_since timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); since timestamptz := coalesce(p_since, now() - interval '30 days');
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'requests', coalesce((select jsonb_agg(public.social_card(sf.follower) || jsonb_build_object('at', sf.created_at))
       from public.social_follows sf where sf.followee = me and sf.status = 'pending' and not public.social_blocked(me, sf.follower)), '[]'::jsonb),
    'accepted', coalesce((select jsonb_agg(public.social_card(sf.followee) || jsonb_build_object('at', sf.accepted_at))
       from public.social_follows sf where sf.follower = me and sf.status = 'accepted' and sf.accepted_at > since), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('itemId', si.id, 'kind', si.kind, 'title', si.title, 'data', si.data,
         'from', public.social_card(sm.invited_by), 'at', sm.updated_at))
       from public.shared_members sm join public.shared_items si on si.id = sm.item_id
       where sm.user_id = me and sm.status = 'invited' and si.deleted_at is null), '[]'::jsonb),
    'joined', coalesce((select jsonb_agg(public.social_card(sm.user_id) || jsonb_build_object('itemId', sm.item_id, 'at', sm.joined_at))
       from public.shared_members sm join public.shared_members mine on mine.item_id = sm.item_id and mine.user_id = me and mine.role = 'owner' and mine.status = 'active'
       where sm.user_id <> me and sm.status = 'active' and sm.joined_at > since), '[]'::jsonb),
    'leaves', coalesce((select jsonb_agg(jsonb_build_object('id', sl.id, 'from', public.social_card(sl.from_user), 'kind', sl.target_kind,
         'targetId', sl.target_id, 'word', sl.word, 'at', sl.created_at) order by sl.created_at desc)
       from (select * from public.social_leaves l2 where l2.to_user = me and l2.seen_at is null
             and not public.social_blocked(me, l2.from_user) order by l2.created_at desc limit 50) sl), '[]'::jsonb));
end $$;

create or replace function public.shared_create(p_id text, p_kind text, p_title text, p_data jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if (select count(*) from public.shared_items si where si.owner_id = me and si.deleted_at is null and si.id <> p_id) >= 30 then
    raise exception 'limit' using errcode = 'P0001'; end if;
  insert into public.shared_items (id, kind, owner_id, title, data) values (p_id, p_kind, me, p_title, coalesce(p_data, '{}'::jsonb))
    on conflict (id) do nothing;
  if (select si.owner_id from public.shared_items si where si.id = p_id) is distinct from me then
    raise exception 'not_allowed' using errcode = 'P0001'; end if;                   -- id taken by someone else
  insert into public.shared_members (item_id, user_id, role, status, joined_at) values (p_id, me, 'owner', 'active', now())
    on conflict (item_id, user_id) do nothing;                                    -- idempotent: safe to retry after offline
  return true;
end $$;

create or replace function public.shared_invite(p_item text, p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); k text; cap int;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not exists (select 1 from public.shared_members sm where sm.item_id = p_item and sm.user_id = me and sm.role = 'owner' and sm.status = 'active') then
    raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if p_user = me or public.social_blocked(me, p_user) or not public.social_mutual(me, p_user) then
    raise exception 'not_allowed' using errcode = 'P0001'; end if;
  select si.kind into k from public.shared_items si where si.id = p_item and si.deleted_at is null;
  cap := case k when 'goal' then 8 when 'habit' then 4 else 0 end;
  if (select count(*) from public.shared_members sm where sm.item_id = p_item and sm.status in ('active', 'invited')) >= cap then
    raise exception 'limit' using errcode = 'P0001'; end if;
  insert into public.shared_members as sm (item_id, user_id, role, status, invited_by) values (p_item, p_user, 'member', 'invited', me)
    on conflict (item_id, user_id) do update set status = 'invited', invited_by = me, updated_at = now()
    where sm.status in ('declined', 'left', 'removed');
  return (select sm2.status from public.shared_members sm2 where sm2.item_id = p_item and sm2.user_id = p_user);
end $$;

create or replace function public.shared_respond(p_item text, p_accept boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  update public.shared_members sm set status = case when p_accept then 'active' else 'declined' end,
         joined_at = case when p_accept then now() end, updated_at = now()
    where sm.item_id = p_item and sm.user_id = me and sm.status = 'invited';
  return found;
end $$;

create or replace function public.shared_leave(p_item text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); my_role text; nxt uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  update public.shared_members sm set status = 'left', updated_at = now()
    where sm.item_id = p_item and sm.user_id = me and sm.status = 'active' returning sm.role into my_role;
  if my_role is null then return false; end if;
  if my_role = 'owner' then
    select sm.user_id into nxt from public.shared_members sm where sm.item_id = p_item and sm.status = 'active' order by sm.joined_at limit 1;
    if nxt is null then
      update public.shared_items si set deleted_at = now(), updated_at = now() where si.id = p_item;
    else
      update public.shared_members sm set role = 'owner', updated_at = now() where sm.item_id = p_item and sm.user_id = nxt;
      update public.shared_members sm set role = 'member' where sm.item_id = p_item and sm.user_id = me;
      update public.shared_items si set owner_id = nxt, updated_at = now() where si.id = p_item;
    end if;
  end if;
  return true;
end $$;

create or replace function public.shared_remove_member(p_item text, p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_user = me or not exists (select 1 from public.shared_members sm where sm.item_id = p_item and sm.user_id = me and sm.role = 'owner' and sm.status = 'active') then
    raise exception 'not_allowed' using errcode = 'P0001'; end if;
  update public.shared_members sm set status = 'removed', updated_at = now()
    where sm.item_id = p_item and sm.user_id = p_user and sm.status in ('active', 'invited');
  return found;
end $$;

create or replace function public.shared_end(p_item text) returns boolean      -- owner stops sharing; members keep a copy if they want
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  update public.shared_items si set deleted_at = now(), updated_at = now()
    where si.id = p_item and si.owner_id = me and si.deleted_at is null;
  return found;
end $$;

-- Pull: everything changed after the per-table cursors, for items I am in. p_item set = the whole item (first join).
create or replace function public.shared_pull(p_since jsonb, p_lim integer default 500, p_item text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); lim int := least(greatest(coalesce(p_lim, 500), 1), 1000);
  cur_items timestamptz := coalesce((p_since->>'items')::timestamptz, '-infinity');
  cur_members timestamptz := coalesce((p_since->>'members')::timestamptz, '-infinity');
  cur_phases timestamptz := coalesce((p_since->>'goal_phases')::timestamptz, '-infinity');
  cur_steps timestamptz := coalesce((p_since->>'goal_steps')::timestamptz, '-infinity');
  cur_activity timestamptz := coalesce((p_since->>'goal_activity')::timestamptz, '-infinity');
  cur_checkins timestamptz := coalesce((p_since->>'habit_checkins')::timestamptz, '-infinity');
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_item is not null then
    if not public.shared_is_member(p_item) then return '{}'::jsonb; end if;
    cur_items := '-infinity'; cur_phases := '-infinity'; cur_steps := '-infinity'; cur_activity := '-infinity'; cur_checkins := '-infinity';
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(row__) order by row__.synced_at) from (
        select si.* from public.shared_items si
        where (p_item is null or si.id = p_item) and si.synced_at > cur_items
          and public.shared_status_of(si.id, me) in ('active', 'invited')
        order by si.synced_at limit lim) row__), '[]'::jsonb),
    'members', coalesce((select jsonb_agg(to_jsonb(row__) || jsonb_build_object('card', public.social_card(row__.user_id)) order by row__.synced_at) from (
        select sm.* from public.shared_members sm
        where (p_item is null or sm.item_id = p_item) and (p_item is not null or sm.synced_at > cur_members)
          and (sm.user_id = me or public.shared_is_member(sm.item_id))
        order by sm.synced_at limit lim) row__), '[]'::jsonb),
    'goal_phases', coalesce((select jsonb_agg(to_jsonb(row__) order by row__.synced_at) from (
        select gp.* from public.shared_goal_phases gp where (p_item is null or gp.item_id = p_item)
          and gp.synced_at > cur_phases and public.shared_is_member(gp.item_id) order by gp.synced_at limit lim) row__), '[]'::jsonb),
    'goal_steps', coalesce((select jsonb_agg(to_jsonb(row__) order by row__.synced_at) from (
        select gs.* from public.shared_goal_steps gs where (p_item is null or gs.item_id = p_item)
          and gs.synced_at > cur_steps and public.shared_is_member(gs.item_id) order by gs.synced_at limit lim) row__), '[]'::jsonb),
    'goal_activity', coalesce((select jsonb_agg(to_jsonb(row__) order by row__.synced_at) from (
        select ga.* from public.shared_goal_activity ga where (p_item is null or ga.item_id = p_item)
          and ga.synced_at > cur_activity and public.shared_is_member(ga.item_id) order by ga.synced_at limit lim) row__), '[]'::jsonb),
    'habit_checkins', coalesce((select jsonb_agg(to_jsonb(row__) order by row__.synced_at) from (
        select hc.* from public.shared_habit_checkins hc where (p_item is null or hc.item_id = p_item)
          and hc.synced_at > cur_checkins and public.shared_is_member(hc.item_id) order by hc.synced_at limit lim) row__), '[]'::jsonb));
end $$;

-- Push: last write wins per row by updated_at; an item's rows only by its active members.
create or replace function public.shared_push(p_tbl text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r jsonb; n integer := 0; k integer; who uuid; asg uuid;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then raise exception 'bad_rows' using errcode = '22023'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    if not public.shared_is_member(r->>'item_id') then continue; end if;
    k := 0;
    if p_tbl = 'items' then
      update public.shared_items si set title = r->>'title', data = coalesce(r->'data', si.data), updated_at = (r->>'updated_at')::timestamptz
        where si.id = r->>'item_id' and si.deleted_at is null and si.updated_at < (r->>'updated_at')::timestamptz;
      get diagnostics k = row_count;
    elsif p_tbl = 'goal_phases' then
      insert into public.shared_goal_phases as gp (id, item_id, title, description, start_date, deadline, status, order_index,
          is_completed, completion_comment, created_at, updated_at, updated_by, deleted_at)
        values (r->>'id', r->>'item_id', r->>'title', r->>'description', r->>'start_date', r->>'deadline', r->>'status',
          (r->>'order_index')::bigint, coalesce((r->>'is_completed')::smallint, 0), r->>'completion_comment', r->>'created_at',
          (r->>'updated_at')::timestamptz, me, null)
        on conflict (id) do update set title = excluded.title, description = excluded.description, start_date = excluded.start_date,
          deadline = excluded.deadline, status = excluded.status, order_index = excluded.order_index, is_completed = excluded.is_completed,
          completion_comment = excluded.completion_comment, updated_at = excluded.updated_at, updated_by = me, deleted_at = null
        where gp.item_id = excluded.item_id and gp.updated_at < excluded.updated_at;
      get diagnostics k = row_count;
    elsif p_tbl = 'goal_steps' then
      who := nullif(r->>'done_by', '')::uuid;
      if who is not null and public.shared_status_of(r->>'item_id', who) is distinct from 'active' then who := null; end if;
      asg := nullif(r->>'assignee_id', '')::uuid;
      if asg is not null and public.shared_status_of(r->>'item_id', asg) is distinct from 'active' then asg := null; end if;
      insert into public.shared_goal_steps as gs (id, item_id, phase_id, title, done, done_at, done_by, estimate_minutes, due_at,
          assignee_id, order_index, created_at, updated_at, updated_by, deleted_at)
        values (r->>'id', r->>'item_id', r->>'phase_id', r->>'title', coalesce((r->>'done')::smallint, 0), r->>'done_at',
          case when coalesce((r->>'done')::smallint, 0) = 1 then coalesce(who, me) end,
          (r->>'estimate_minutes')::bigint, r->>'due_at', asg, (r->>'order_index')::bigint, r->>'created_at',
          (r->>'updated_at')::timestamptz, me, null)
        on conflict (id) do update set phase_id = excluded.phase_id, title = excluded.title, done = excluded.done, done_at = excluded.done_at,
          done_by = excluded.done_by, estimate_minutes = excluded.estimate_minutes, due_at = excluded.due_at, assignee_id = excluded.assignee_id,
          order_index = excluded.order_index, updated_at = excluded.updated_at, updated_by = me, deleted_at = null
        where gs.item_id = excluded.item_id and gs.updated_at < excluded.updated_at;
      get diagnostics k = row_count;
    elsif p_tbl = 'goal_activity' then
      insert into public.shared_goal_activity (id, item_id, actor_id, type, payload, created_at)
        values (r->>'id', r->>'item_id', me, left(r->>'type', 40), coalesce(r->'payload', '{}'::jsonb), r->>'created_at')
        on conflict (id) do nothing;                                               -- append-only; actor is always the caller
      get diagnostics k = row_count;
    elsif p_tbl = 'habit_checkins' then
      insert into public.shared_habit_checkins as hc (item_id, user_id, day, kind, updated_at, deleted_at)
        values (r->>'item_id', me, (r->>'day')::date, r->>'kind', (r->>'updated_at')::timestamptz, (r->>'deleted_at')::timestamptz)
        on conflict (item_id, user_id, day) do update set kind = excluded.kind, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
        where hc.updated_at < excluded.updated_at;
      get diagnostics k = row_count;
    else
      raise exception 'bad_table' using errcode = '22023';
    end if;
    n := n + k;
  end loop;
  return n;
end $$;

create or replace function public.shared_delete(p_tbl text, p_ids jsonb, p_at text) returns integer
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n integer := 0; at_ts timestamptz := p_at::timestamptz;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if p_tbl = 'goal_phases' then
    update public.shared_goal_phases gp set deleted_at = at_ts, updated_at = at_ts, updated_by = me
      where gp.id in (select jsonb_array_elements_text(p_ids)) and public.shared_is_member(gp.item_id) and gp.updated_at < at_ts;
  elsif p_tbl = 'goal_steps' then
    update public.shared_goal_steps gs set deleted_at = at_ts, updated_at = at_ts, updated_by = me
      where gs.id in (select jsonb_array_elements_text(p_ids)) and public.shared_is_member(gs.item_id) and gs.updated_at < at_ts;
  else
    raise exception 'bad_table' using errcode = '22023';
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- "Delete my Grove data". Owned items are handed over or ended; steps and logbook lines I wrote stay with the team.
create or replace function public.social_forget_me() returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); it text;
begin
  if me is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  for it in select sm.item_id from public.shared_members sm where sm.user_id = me and sm.status = 'active' loop
    perform public.shared_leave(it);
  end loop;
  delete from public.shared_members sm where sm.user_id = me and sm.status <> 'left';
  delete from public.shared_habit_checkins hc where hc.user_id = me;
  delete from public.social_leaves sl where sl.from_user = me or sl.to_user = me;
  delete from public.social_follows sf where sf.follower = me or sf.followee = me;
  delete from public.social_blocks sb where sb.blocker = me;
  delete from public.social_snapshots ss where ss.user_id = me;
  delete from public.social_codes sc where sc.user_id = me;
  delete from public.social_rate sr where sr.user_id = me;
  delete from public.social_profiles sp where sp.user_id = me;
  return true;
end $$;

-- 6. Grants: functions only for signed-in users. Internal helpers are not callable by clients.
do $$ declare f text; begin
  foreach f in array array[
    'social_ensure_me(text, text)', 'social_rotate_code()', 'social_find_by_code(text)', 'social_request_follow(uuid)',
    'social_respond_follow(uuid, boolean)', 'social_block(uuid)', 'social_send_leaf(uuid, text, text, text)', 'social_grove()',
    'social_person(uuid)', 'social_inbox(timestamptz)', 'shared_create(text, text, text, jsonb)', 'shared_invite(text, uuid)',
    'shared_respond(text, boolean)', 'shared_leave(text)', 'shared_remove_member(text, uuid)', 'shared_end(text)',
    'shared_pull(jsonb, integer, text)', 'shared_push(text, jsonb)', 'shared_delete(text, jsonb, text)', 'social_forget_me()',
    -- used inside RLS policies, so callable:
    'social_can_see_card(uuid)', 'social_can_see_snapshot(uuid)', 'shared_is_member(text)', 'shared_status_of(text, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['social_card(uuid)', 'social_rate_ok(text, integer, interval)', 'social_new_code()',
                           'social_blocked(uuid, uuid)', 'social_mutual(uuid, uuid)', 'shared_stamp()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- 7. Checks (expect: 13 tables, every one with rowsecurity = true; no policy for anon; one row for shared_habit_id;
--    anon has no table privileges; the sync_push text does not name habits columns one by one)
select tablename, rowsecurity from pg_tables where schemaname = 'public' and (tablename like 'social_%' or tablename like 'shared_%');
select tablename, policyname, roles, cmd from pg_policies where schemaname = 'public' and (tablename like 'social_%' or tablename like 'shared_%') order by 1, 2;
select column_name from information_schema.columns where table_schema = 'public' and table_name = 'habits' and column_name = 'shared_habit_id';
select grantee, table_name, privilege_type from information_schema.role_table_grants
  where table_schema = 'public' and grantee = 'anon' and (table_name like 'social_%' or table_name like 'shared_%');   -- expect 0 rows
select pg_get_functiondef('public.sync_push(text, jsonb)'::regprocedure);   -- must not list habits columns one by one
