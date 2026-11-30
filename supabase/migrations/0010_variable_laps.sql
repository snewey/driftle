-- Days from 2026-12-01 have 1-3 laps (bigger maps = fewer laps). Earlier days stay exactly 3.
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
