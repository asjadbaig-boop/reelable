-- AI Reel Maker: tables, who may see what, and the job queue.
-- Run once: Supabase > SQL Editor > New query > paste everything > Run.
-- It is all or nothing: if any line fails, nothing is changed.
begin;

-- Functions with extra rights live here. This schema is not reachable from the internet.
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

------------------------------------------------------------------ tables

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  phone text not null default '' check (char_length(phone) <= 40),
  logo_key text check (starts_with(logo_key, owner_id::text || '/businesses/')),
  -- The main language of the speaker. Can be changed for each reel.
  language text not null default 'hindi' check (language in ('hindi', 'odia')),
  created_at timestamptz not null default now()
);
create index on public.businesses (owner_id, name);

create table public.reels (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  business_id uuid references public.businesses (id) on delete set null,

  -- Exactly what the owner typed. An empty text is hidden in the reel.
  -- Copied from the business, so changing the business later does not change an old reel.
  business_name text not null default '' check (char_length(business_name) <= 80),
  phone text not null default '' check (char_length(phone) <= 40),
  price text not null default '' check (char_length(price) <= 40),
  offer text not null default '' check (char_length(offer) <= 80),
  language text not null default 'hindi' check (language in ('hindi', 'odia')),
  template text not null default 'new_arrival' check (template in ('new_arrival')),
  music_on boolean not null default true,

  -- Files in the private R2 bucket. Every name starts with the owner's id.
  raw_key text check (starts_with(raw_key, owner_id::text || '/')),
  logo_key text check (starts_with(logo_key, owner_id::text || '/')),
  photo_keys text[] not null default '{}' check (cardinality(photo_keys) <= 6),
  cut_key text, before_key text, reel_key text, thumb_key text,
  -- Set when the cut video, photos and "before" video were deleted. No corrections after that.
  files_deleted_at timestamptz,

  -- The queue.
  status text not null default 'uploading' check (status in ('uploading', 'queued', 'working', 'done', 'failed')),
  job text not null default 'full' check (job in ('full', 'rerender')),
  step text not null default '',
  progress integer not null default 0 check (progress between 0 and 100),
  attempts integer not null default 0,
  -- A new secret number each time a worker takes the job. Only its holder may change the job.
  claim uuid,
  beat_at timestamptz,
  run_after timestamptz not null default now(),
  -- First time it was sent. Counts for the daily limit; corrections and retries do not.
  submitted_at timestamptz,
  finished_at timestamptz,
  error text not null default '',

  -- What the editor made: enough to draw the reel again without any paid service.
  state jsonb, edit jsonb,
  -- The caption words after corrections, one for each word in `state`. Empty = hidden.
  texts text[] not null default '{}',
  notes text[] not null default '{}',
  music_credit text not null default '',
  video_seconds numeric, work_seconds numeric,
  created_at timestamptz not null default now()
);
create index on public.reels (owner_id, created_at desc);
create index on public.reels (business_id);
create index on public.reels (run_after) where status in ('queued', 'working');

-- One line for each paid answer. Kept when a reel is deleted, because the money was spent.
create table public.cost_logs (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  reel_id uuid references public.reels (id) on delete set null,
  service text not null, what text not null,
  cost_inr numeric(10, 4) not null,
  seconds numeric, note text not null default '',
  created_at timestamptz not null default now()
);
create index on public.cost_logs (reel_id);
create index on public.cost_logs (owner_id, created_at);

-- When the worker was last heard from: "Editor online / offline".
create table public.worker_status (id text primary key, last_seen_at timestamptz not null default now());

-- One single row. The worker copies DAILY_REEL_LIMIT from .env.local into it when it starts.
create table public.settings (
  id boolean primary key default true check (id),
  daily_reel_limit integer not null default 10 check (daily_reel_limit between 0 and 1000)
);
insert into public.settings default values;

------------------------------------------------------------------ who may see what

alter table public.businesses enable row level security;
alter table public.reels enable row level security;
alter table public.cost_logs enable row level security;
alter table public.worker_status enable row level security;
alter table public.settings enable row level security;

-- Start from nothing, then give each role only what it needs. Not logged in ("anon") = nothing at all.
revoke all on public.businesses, public.reels, public.cost_logs, public.worker_status, public.settings from anon, authenticated;
grant select, insert, update, delete on public.businesses, public.reels, public.cost_logs, public.worker_status, public.settings to service_role;

grant select, delete on public.businesses to authenticated;
grant insert (id, name, phone, logo_key, language), update (name, phone, logo_key, language) on public.businesses to authenticated;
create policy "own businesses" on public.businesses for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

-- A user may open an empty reel to upload into. Everything after that goes through the functions below.
grant select, insert (id) on public.reels to authenticated;
create policy "read own reels" on public.reels for select to authenticated using ((select auth.uid()) = owner_id);
create policy "open an empty reel" on public.reels for insert to authenticated
  with check ((select auth.uid()) = owner_id and status = 'uploading');

grant select on public.cost_logs, public.worker_status, public.settings to authenticated;
create policy "read own costs" on public.cost_logs for select to authenticated using ((select auth.uid()) = owner_id);
create policy "see if the editor is online" on public.worker_status for select to authenticated using (true);
create policy "see the daily limit" on public.settings for select to authenticated using (true);

------------------------------------------------------------------ what a user may do with a reel

-- Midnight in India.
create function private.today() returns timestamptz language sql stable set search_path = '' as $$
  select date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
$$;

create function public.reels_today() returns integer language sql stable set search_path = '' as $$
  select count(*)::integer from public.reels where owner_id = auth.uid() and submitted_at >= private.today()
$$;

-- Heard from in the last 45 seconds. The clock of the database decides, not the clock of the web app.
create function public.editor_online() returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.worker_status where last_seen_at > now() - interval '45 seconds')
$$;

-- "Make my reel": the files are there, put the reel in the queue.
create function private.submit_reel(p_id uuid, p_business_id uuid, p_business_name text, p_phone text, p_price text, p_offer text,
  p_language text, p_template text, p_music_on boolean, p_raw_key text, p_logo_key text, p_photo_keys text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  folder text := me::text || '/reels/' || p_id::text || '/';
  most integer;
begin
  if me is null then raise exception 'Please log in again.'; end if;
  if p_raw_key is null or exists (select 1 from unnest(p_photo_keys || array[p_raw_key, coalesce(p_logo_key, folder)]) k where k is null or not starts_with(k, folder)) then
    raise exception 'A file does not belong to this reel. Please choose the files again.';
  end if;
  if p_business_id is not null and not exists (select 1 from public.businesses b where b.id = p_business_id and b.owner_id = me) then
    raise exception 'This business was not found.';
  end if;
  -- One at a time, so two phones cannot both take the last free place of the day.
  perform pg_advisory_xact_lock(hashtext(me::text));
  select s.daily_reel_limit into most from public.settings s;
  if (select count(*) from public.reels r where r.owner_id = me and r.submitted_at >= private.today()) >= most then
    raise exception 'The daily limit of % reels is reached. You can make the next one tomorrow.', most;
  end if;
  update public.reels r set business_id = p_business_id, business_name = btrim(p_business_name), phone = btrim(p_phone),
    price = btrim(p_price), offer = btrim(p_offer), language = p_language, template = p_template, music_on = p_music_on,
    raw_key = p_raw_key, logo_key = p_logo_key, photo_keys = p_photo_keys,
    status = 'queued', job = 'full', submitted_at = now(), run_after = now()
  where r.id = p_id and r.owner_id = me and r.status = 'uploading';
  if not found then raise exception 'This reel was already sent.'; end if;
end $$;

-- Corrections. The job is always a re-render, which has no access to paid services.
create function private.fix_reel(p_id uuid, p_texts text[], p_business_name text, p_phone text, p_price text, p_offer text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please log in again.'; end if;
  if exists (select 1 from unnest(p_texts) t where t is null or char_length(t) > 60) then
    raise exception 'A caption word can have at most 60 letters.';
  end if;
  update public.reels r set texts = p_texts, business_name = btrim(p_business_name), phone = btrim(p_phone),
    price = btrim(p_price), offer = btrim(p_offer),
    status = 'queued', job = 'rerender', attempts = 0, claim = null, step = '', progress = 0, error = '', run_after = now()
  where r.id = p_id and r.owner_id = auth.uid() and r.status in ('done', 'failed') and r.state is not null
    and r.files_deleted_at is null and cardinality(r.texts) = cardinality(p_texts);
  if not found then raise exception 'These corrections could not be saved. Reload the page and try again.'; end if;
end $$;

create function private.retry_reel(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please log in again.'; end if;
  update public.reels r set status = 'queued', attempts = 0, claim = null, step = '', progress = 0, error = '', run_after = now()
  where r.id = p_id and r.owner_id = auth.uid() and r.status = 'failed'
    and case r.job when 'full' then r.raw_key is not null else r.files_deleted_at is null end;
  if not found then raise exception 'This reel cannot be tried again, because its files were already deleted. Please make a new one.'; end if;
end $$;

-- The app can reach only these thin copies.
create function public.submit_reel(p_id uuid, p_business_id uuid, p_business_name text, p_phone text, p_price text, p_offer text,
  p_language text, p_template text, p_music_on boolean, p_raw_key text, p_logo_key text, p_photo_keys text[])
returns void language sql set search_path = '' as $$
  select private.submit_reel(p_id, p_business_id, p_business_name, p_phone, p_price, p_offer, p_language, p_template, p_music_on, p_raw_key, p_logo_key, p_photo_keys)
$$;
create function public.fix_reel(p_id uuid, p_texts text[], p_business_name text, p_phone text, p_price text, p_offer text)
returns void language sql set search_path = '' as $$
  select private.fix_reel(p_id, p_texts, p_business_name, p_phone, p_price, p_offer)
$$;
create function public.retry_reel(p_id uuid) returns void language sql set search_path = '' as $$ select private.retry_reel(p_id) $$;

------------------------------------------------------------------ what the worker does

-- Take the oldest waiting reel. "skip locked" means two workers never get the same one.
-- A reel whose worker has been silent for 2 minutes is taken over, but nothing is started more than 3 times.
create function public.claim_reel() returns setof public.reels language plpgsql set search_path = '' as $$
declare taken uuid;
begin
  update public.reels r set status = 'failed', claim = null, finished_at = now(),
    error = 'The editor stopped three times while making this reel. Press Retry to try once more.'
  where r.status = 'working' and r.beat_at < now() - interval '2 minutes' and r.attempts >= 3;

  select r.id into taken from public.reels r
  where (r.status = 'queued' and r.run_after <= now())
     or (r.status = 'working' and r.beat_at < now() - interval '2 minutes' and r.attempts < 3)
  order by r.run_after limit 1 for update skip locked;
  if taken is null then return; end if;

  return query update public.reels r set status = 'working', claim = gen_random_uuid(), attempts = r.attempts + 1,
    beat_at = now(), step = '', progress = 0, error = '' where r.id = taken returning r.*;
end $$;

-- Every 15 seconds: "I am here", and how far the job is. False = the job no longer belongs to this worker.
create function public.beat(p_claim uuid default null, p_step text default '', p_progress integer default 0)
returns boolean language plpgsql set search_path = '' as $$
begin
  insert into public.worker_status (id, last_seen_at) values ('editor', now())
    on conflict (id) do update set last_seen_at = now();
  if p_claim is null then return true; end if;
  update public.reels r set beat_at = now(), step = p_step, progress = p_progress where r.claim = p_claim and r.status = 'working';
  return found;
end $$;

------------------------------------------------------------------ who may call which function

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on all functions in schema private to authenticated;
revoke execute on function public.reels_today, public.editor_online, public.submit_reel, public.fix_reel, public.retry_reel, public.claim_reel, public.beat from public, anon, authenticated;
grant execute on function public.reels_today, public.editor_online, public.submit_reel, public.fix_reel, public.retry_reel to authenticated;
grant execute on function public.claim_reel, public.beat to service_role;

commit;

-- Tell the data interface about the new tables at once.
notify pgrst, 'reload schema';
