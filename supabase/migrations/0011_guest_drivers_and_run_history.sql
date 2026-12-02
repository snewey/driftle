-- Guest drivers + run history.
-- 1) Anyone can race without an account: the game signs them in anonymously (Supabase anonymous auth)
--    and gives them a numbered name, Driver-000001, Driver-000002, ... Guests can race and post times
--    but can't change their car or their name.
-- 2) Every finished run is now kept (up to 40 per driver per day, for 30 days) so videos can show all attempts.

create sequence if not exists public.guest_driver_seq;

create or replace function public.is_guest()
 returns boolean language sql stable set search_path to ''
as $$ select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) $$;

-- Guests get their numbered name from the server only; nobody else may use the Driver-N pattern.
create or replace function public.guard_profile_names()
 returns trigger language plpgsql set search_path to ''
as $$
begin
  if coalesce(current_setting('driftle.guest', true), '') <> '1'
     and (new.name ~* '^driver[ _-]?[0-9]+$' or public.is_guest()) then
    raise exception 'That driver name is reserved.';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard_names on public.profiles;
create trigger profiles_guard_names before insert on public.profiles for each row execute function public.guard_profile_names();

create or replace function public.claim_guest_name()
 returns text language plpgsql security definer set search_path to ''
as $$
declare uid uuid := auth.uid(); nm text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select name into nm from public.profiles where id = uid;
  if found then return nm; end if;
  if not public.is_guest() then raise exception 'not a guest'; end if;
  nm := 'Driver-' || lpad(nextval('public.guest_driver_seq')::text, 6, '0');
  perform set_config('driftle.guest', '1', true);
  insert into public.profiles (id, name) values (uid, nm);
  perform set_config('driftle.guest', '', true);
  return nm;
end $$;

create or replace function public.name_available(p_name text)
 returns boolean language sql stable set search_path to ''
as $$
  select p_name !~* '^driver[ _-]?[0-9]+$' and not exists (
    select 1 from public.profiles
    where lower(regexp_replace(name, '[ _-]', '', 'g')) = lower(regexp_replace(p_name, '[ _-]', '', 'g'))
  );
$$;

-- Guests can't rename. A guest who makes a real account picks a name once without using up the weekly change.
create or replace function public.rename_driver(p_name text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  uid uuid := auth.uid();
  cur record;
  clean text := btrim(coalesce(p_name, ''));
  next_ok timestamptz;
  was_guest_name boolean;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if public.is_guest() then raise exception 'Create a free account to choose your own name.'; end if;
  select * into cur from public.profiles where id = uid for update;
  if not found then raise exception 'no profile'; end if;
  if clean !~ '^(?=.*[A-Za-z0-9])[A-Za-z0-9_ -]{2,16}$' then
    raise exception 'Driver name: 2-16 letters, numbers, spaces, - or _.';
  end if;
  if clean ~* '^driver[ _-]?[0-9]+$' then raise exception 'That driver name is reserved.'; end if;
  if clean = cur.name then
    return jsonb_build_object('name', cur.name, 'changed', false);
  end if;
  was_guest_name := cur.name ~* '^driver-[0-9]+$';
  next_ok := cur.name_changed_at + interval '7 days';
  if cur.name_changed_at is not null and now() < next_ok then
    raise exception 'You can change your name again on %.', to_char(next_ok at time zone 'utc', 'DD Mon YYYY HH24:MI "UTC"');
  end if;
  perform set_config('driftle.renaming', '1', true);
  begin
    update public.profiles set name = clean, name_changed_at = case when was_guest_name then null else now() end where id = uid;
  exception when unique_violation then
    raise exception 'That driver name is taken. Pick another.';
  end;
  perform set_config('driftle.renaming', '', true);
  return jsonb_build_object('name', clean, 'changed', true, 'next_change_at', now() + interval '7 days');
end $function$;

create or replace function public.set_loadout(p_car text, p_paint text, p_flame text, p_exhaust text, p_spoiler text, p_wheels text, p_glow text, p_side text, p_top text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if public.is_guest() then raise exception 'Create a free account to customise your car.'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no profile'; end if;
  perform public.require_owned(uid, p_car, 'car');
  perform public.require_owned(uid, p_paint, 'paint');
  perform public.require_owned(uid, p_flame, 'flame');
  perform public.require_owned(uid, p_exhaust, 'exhaust');
  perform public.require_owned(uid, p_spoiler, 'spoiler');
  perform public.require_owned(uid, p_wheels, 'wheels');
  perform public.require_owned(uid, p_glow, 'glow');
  p_side := coalesce(p_side, '');
  p_top := coalesce(p_top, '');
  if (p_side <> '' and p_side not like 'data:image/png;base64,%') or (p_top <> '' and p_top not like 'data:image/png;base64,%') then
    raise exception 'bad drawing';
  end if;
  if length(p_side) >= 90000 or length(p_top) >= 90000 then raise exception 'drawing too big'; end if;
  insert into public.loadouts (user_id, car, paint, flame, exhaust, spoiler, wheels, glow, decal_side, decal_top, updated_at)
  values (uid, p_car, p_paint, p_flame, p_exhaust, p_spoiler, p_wheels, p_glow, p_side, p_top, now())
  on conflict (user_id) do update set car = excluded.car, paint = excluded.paint, flame = excluded.flame,
    exhaust = excluded.exhaust, spoiler = excluded.spoiler, wheels = excluded.wheels, glow = excluded.glow,
    decal_side = excluded.decal_side, decal_top = excluded.decal_top, updated_at = now();
end $function$;

create or replace function public.buy_item(p_item text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  uid uuid := auth.uid();
  it record;
  have integer;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if public.is_guest() then raise exception 'Create a free account to use the garage.'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no profile'; end if;
  select * into it from public.shop_items where id = p_item;
  if not found then raise exception 'unknown item'; end if;
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  select coins into have from public.wallets where user_id = uid for update;
  if (it.cost = 0 and not it.top3_only) or exists (select 1 from public.unlocks where user_id = uid and item_id = p_item) then
    return jsonb_build_object('coins', have, 'item', p_item, 'already_owned', true);
  end if;
  if it.top3_only then raise exception 'this item is a reward for finishing in the top 3'; end if;
  if have < it.cost then raise exception 'not enough Drift Coins'; end if;
  update public.wallets set coins = coins - it.cost where user_id = uid;
  insert into public.unlocks (user_id, item_id) values (uid, p_item);
  return jsonb_build_object('coins', have - it.cost, 'item', p_item, 'already_owned', false);
end $function$;

-- Every finished run, not just the best. Only the owner can read their own rows; nobody can write directly.
create table if not exists public.daily_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  time_ms integer not null,
  laps integer[] not null default '{}',
  inputs text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists daily_runs_user_day on public.daily_runs (user_id, day);
create index if not exists daily_runs_day on public.daily_runs (day);
alter table public.daily_runs enable row level security;
drop policy if exists "see own runs" on public.daily_runs;
create policy "see own runs" on public.daily_runs for select using (user_id = (select auth.uid()));
revoke all on public.daily_runs from anon, authenticated;
grant select on public.daily_runs to authenticated;

-- Where you stand on a day's board, even when you are outside the top of the list.
create or replace function public.my_standing(p_day date)
 returns jsonb language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object(
    'rank', (select count(*) + 1 from public.daily_bests x where x.day = p_day and x.time_ms < b.time_ms),
    'time_ms', b.time_ms,
    'total', (select count(*) from public.daily_bests x where x.day = p_day))
  from public.daily_bests b where b.user_id = auth.uid() and b.day = p_day;
$$;

-- submit_run: same as before, plus it keeps every finished run.
create or replace function public.submit_run(p_day date, p_time_ms integer, p_laps integer[], p_ghost text, p_inputs text default ''::text, p_boosts integer default 0)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  uid uuid := auth.uid();
  utc_now timestamp := (now() at time zone 'utc');
  today date := utc_now::date;
  improved boolean;
  prev_best integer;
  best integer;
  rnk integer;
  st record;
  c_finish integer := 0;
  c_boost integer := 0;
  c_pb integer := 0;
  c_top integer := 0;
  total integer;
  wallet integer;
  nlaps integer := array_length(p_laps, 1);
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no profile'; end if;
  if not (p_day = today or (p_day = today - 1 and utc_now < today + interval '10 minutes')) then
    raise exception 'wrong day';
  end if;
  if p_time_ms < 20000 or p_time_ms > 900000 then raise exception 'bad time'; end if;
  if nlaps is null
     or (p_day < date '2026-12-01' and nlaps <> 3)
     or (p_day >= date '2026-12-01' and (nlaps < 1 or nlaps > 3))
     or length(p_ghost) >= 150000 or length(coalesce(p_inputs, '')) >= 30000 then
    raise exception 'bad run';
  end if;

  -- keep every finished run (40 per driver per day), and tidy up old ones now and then
  if (select count(*) from public.daily_runs where user_id = uid and day = p_day) < 40 then
    insert into public.daily_runs (user_id, day, time_ms, laps, inputs) values (uid, p_day, p_time_ms, p_laps, coalesce(p_inputs, ''));
  end if;
  if random() < 0.02 then delete from public.daily_runs where day < today - 30; end if;

  select time_ms into prev_best from public.daily_bests where user_id = uid and day = p_day;

  insert into public.daily_bests (user_id, day, time_ms, laps, ghost, inputs)
  values (uid, p_day, p_time_ms, p_laps, p_ghost, coalesce(p_inputs, ''))
  on conflict (user_id, day) do update
    set time_ms = excluded.time_ms, laps = excluded.laps, ghost = excluded.ghost, inputs = excluded.inputs, updated_at = now()
    where excluded.time_ms < public.daily_bests.time_ms
  returning true into improved;
  improved := coalesce(improved, false);

  select time_ms into best from public.daily_bests where user_id = uid and day = p_day;
  select count(*) + 1 into rnk from public.daily_bests where day = p_day and time_ms < best;

  insert into public.daily_stats (user_id, day) values (uid, p_day) on conflict do nothing;
  select * into st from public.daily_stats where user_id = uid and day = p_day for update;
  if st.finishes < 10 then
    c_finish := 50;
    c_boost := least(greatest(coalesce(p_boosts, 0), 0), 20) * 2;
    update public.daily_stats set finishes = finishes + 1 where user_id = uid and day = p_day;
  end if;
  if improved then
    if prev_best is null then
      c_pb := 100;
    elsif st.improvements < 5 then
      c_pb := 30;
      update public.daily_stats set improvements = improvements + 1 where user_id = uid and day = p_day;
    end if;
    if rnk = 1 and not st.top_paid then
      c_top := 50;
      update public.daily_stats set top_paid = true where user_id = uid and day = p_day;
    end if;
  end if;
  total := c_finish + c_boost + c_pb + c_top;
  insert into public.wallets (user_id, coins, earned_total) values (uid, total, total)
  on conflict (user_id) do update set coins = public.wallets.coins + total, earned_total = public.wallets.earned_total + total
  returning coins into wallet;

  return jsonb_build_object(
    'improved', improved, 'best_ms', best, 'rank', rnk,
    'coins', jsonb_build_object('finish', c_finish, 'boosts', c_boost, 'pb', c_pb, 'top', c_top, 'total', total),
    'wallet', wallet);
end $function$;

-- Only signed-in sessions (guests count as signed in) may call these two.
revoke execute on function public.claim_guest_name() from public, anon;
revoke execute on function public.my_standing(date) from public, anon;
grant execute on function public.claim_guest_name() to authenticated;
grant execute on function public.my_standing(date) to authenticated;
