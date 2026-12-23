-- AI Reel Maker: the templates "Offer" and "Shop intro", changing the template of a finished reel, and the address of a shop.
-- Run once, after 0001: Supabase > SQL Editor > New query > paste everything > Run.
-- It is all or nothing: if any line fails, nothing is changed. Nothing is deleted, and an older version of the app goes on working.
begin;

------------------------------------------------------------------ the address

-- Exactly what the owner typed. An empty text is hidden in the reel.
alter table public.businesses add column address text not null default '' check (char_length(address) <= 120);
alter table public.reels add column address text not null default '' check (char_length(address) <= 120);
grant insert (address), update (address) on public.businesses to authenticated;

------------------------------------------------------------------ the templates

alter table public.reels drop constraint reels_template_check;
alter table public.reels add constraint reels_template_check check (template in ('new_arrival', 'offer', 'shop_intro'));

------------------------------------------------------------------ the functions, each with one or two more details at the end

drop function public.submit_reel(uuid, uuid, text, text, text, text, text, text, boolean, text, text, text[]);
drop function private.submit_reel(uuid, uuid, text, text, text, text, text, text, boolean, text, text, text[]);
drop function public.fix_reel(uuid, text[], text, text, text, text);
drop function private.fix_reel(uuid, text[], text, text, text, text);

-- "Make my reel": the files are there, put the reel in the queue. As in 0001, and with the address.
create function private.submit_reel(p_id uuid, p_business_id uuid, p_business_name text, p_phone text, p_price text, p_offer text,
  p_language text, p_template text, p_music_on boolean, p_raw_key text, p_logo_key text, p_photo_keys text[], p_address text)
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
    price = btrim(p_price), offer = btrim(p_offer), address = btrim(p_address), language = p_language, template = p_template, music_on = p_music_on,
    raw_key = p_raw_key, logo_key = p_logo_key, photo_keys = p_photo_keys,
    status = 'queued', job = 'full', submitted_at = now(), run_after = now()
  where r.id = p_id and r.owner_id = me and r.status = 'uploading';
  if not found then raise exception 'This reel was already sent.'; end if;
end $$;

-- Corrections, and another template. The job is always a re-render, which has no access to paid services.
-- An address or a template that is not given stays as it is.
create function private.fix_reel(p_id uuid, p_texts text[], p_business_name text, p_phone text, p_price text, p_offer text, p_address text, p_template text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please log in again.'; end if;
  if exists (select 1 from unnest(p_texts) t where t is null or char_length(t) > 60) then
    raise exception 'A caption word can have at most 60 letters.';
  end if;
  update public.reels r set texts = p_texts, business_name = btrim(p_business_name), phone = btrim(p_phone),
    price = btrim(p_price), offer = btrim(p_offer), address = coalesce(btrim(p_address), r.address), template = coalesce(p_template, r.template),
    status = 'queued', job = 'rerender', attempts = 0, claim = null, step = '', progress = 0, error = '', run_after = now()
  where r.id = p_id and r.owner_id = auth.uid() and r.status in ('done', 'failed') and r.state is not null
    and r.files_deleted_at is null and cardinality(r.texts) = cardinality(p_texts);
  if not found then raise exception 'These corrections could not be saved. Reload the page and try again.'; end if;
end $$;

-- The app can reach only these thin copies. The new details have a usual value, so an app that does not know them yet can still call them.
create function public.submit_reel(p_id uuid, p_business_id uuid, p_business_name text, p_phone text, p_price text, p_offer text,
  p_language text, p_template text, p_music_on boolean, p_raw_key text, p_logo_key text, p_photo_keys text[], p_address text default '')
returns void language sql set search_path = '' as $$
  select private.submit_reel(p_id, p_business_id, p_business_name, p_phone, p_price, p_offer, p_language, p_template, p_music_on, p_raw_key, p_logo_key, p_photo_keys, p_address)
$$;
create function public.fix_reel(p_id uuid, p_texts text[], p_business_name text, p_phone text, p_price text, p_offer text, p_address text default null, p_template text default null)
returns void language sql set search_path = '' as $$
  select private.fix_reel(p_id, p_texts, p_business_name, p_phone, p_price, p_offer, p_address, p_template)
$$;

------------------------------------------------------------------ who may call which function

revoke execute on function private.submit_reel, private.fix_reel, public.submit_reel, public.fix_reel from public, anon, authenticated;
grant execute on function private.submit_reel, private.fix_reel, public.submit_reel, public.fix_reel to authenticated;

commit;

-- Tell the data interface about the changes at once.
notify pgrst, 'reload schema';
