-- GOAL-5: goal cover banners. NOT applied yet: run it once in the Supabase SQL editor of the shuuchuu project
-- (ref jmplqgwojpnszvpslshd). Safe to run twice. Never run it on the old project atoudatskiysjenvmtvg.
--
-- goals.cover      text    NULL | 'preset:<id>' | 'data:image/webp;base64,...' (an uploaded picture, 200 KB at most)
-- goals.cover_pos  bigint  vertical focal point 0-100 for an uploaded picture (bigint like every synced integer)
--
-- Rows, RLS policies, indexes and the sync_* functions stay as they are: the columns are nullable and have no default.

alter table public.goals add column if not exists cover text;
alter table public.goals add column if not exists cover_pos bigint;

-- Check 1: both columns exist (expect two rows).
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'goals' and column_name in ('cover', 'cover_pos');

-- Check 2: how sync_push writes rows. If the text below builds the row with jsonb_populate_record(set) or a
-- dynamic column list, nothing more is needed. If it names the goals columns one by one, send that text to the
-- developer before turning covers on: the function must learn the two new columns.
select pg_get_functiondef('public.sync_push(text, jsonb)'::regprocedure);
