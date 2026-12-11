-- Drift Boxes, one car for everyone, tyre smoke and flags.
-- RUN THIS BEFORE (or together with) the game update that uses it. Nothing here changes how any existing item or loadout works.
-- The server rolls every box, so players cannot pick or fake what they get. Odds and prices match src/catalog.js (tests check this).

alter table public.shop_items drop constraint if exists shop_items_kind_check;
alter table public.shop_items add constraint shop_items_kind_check check (kind in ('car','paint','flame','exhaust','spoiler','wheels','glow','smoke','flag'));
alter table public.shop_items add column if not exists box_only boolean not null default false;
alter table public.shop_items add column if not exists rarity text check (rarity in ('common','rare','epic','legendary'));

insert into public.shop_items (id, kind, name, cost) values
  ('paint_midnight', 'paint', 'Midnight Metal', 999999),
  ('paint_emerald', 'paint', 'Emerald', 999999),
  ('paint_ruby', 'paint', 'Ruby', 999999),
  ('paint_sapphire', 'paint', 'Sapphire', 999999),
  ('paint_lava', 'paint', 'Lava Flow', 999999),
  ('paint_pulse', 'paint', 'Neon Pulse', 999999),
  ('paint_aurora', 'paint', 'Aurora', 999999),
  ('paint_prism', 'paint', 'Prism', 999999),
  ('whl_lime', 'wheels', 'Neon Lime', 999999),
  ('whl_flame', 'wheels', 'Hot Rims', 999999),
  ('whl_ice', 'wheels', 'Ice Blades', 999999),
  ('whl_rainbow', 'wheels', 'Spectrum', 999999),
  ('glow_orange', 'glow', 'Ember Glow', 999999),
  ('glow_cyan', 'glow', 'Cyan Glow', 999999),
  ('smoke_match', 'smoke', 'Match my flames', 0),
  ('smoke_dust', 'smoke', 'Plain dust', 0),
  ('smoke_white', 'smoke', 'Ghost White', 999999),
  ('smoke_pink', 'smoke', 'Bubblegum', 999999),
  ('smoke_blue', 'smoke', 'Ice Blue', 999999),
  ('smoke_green', 'smoke', 'Toxic', 999999),
  ('smoke_purple', 'smoke', 'Violet Haze', 999999),
  ('smoke_red', 'smoke', 'Red Mist', 999999),
  ('smoke_gold', 'smoke', 'Gold Dust', 999999),
  ('smoke_fire', 'smoke', 'Ember', 999999),
  ('smoke_rainbow', 'smoke', 'Rainbow Smoke', 999999),
  ('flag_none', 'flag', 'No flag', 0),
  ('flag_jp', 'flag', 'Japan', 999999),
  ('flag_fr', 'flag', 'France', 999999),
  ('flag_it', 'flag', 'Italy', 999999),
  ('flag_de', 'flag', 'Germany', 999999),
  ('flag_nl', 'flag', 'Netherlands', 999999),
  ('flag_ie', 'flag', 'Ireland', 999999),
  ('flag_se', 'flag', 'Sweden', 999999),
  ('flag_us', 'flag', 'USA', 999999),
  ('flag_uk', 'flag', 'United Kingdom', 999999),
  ('flag_check', 'flag', 'Chequered', 999999)
on conflict (id) do update set kind = excluded.kind, name = excluded.name, cost = excluded.cost;

update public.shop_items set box_only = true, rarity = v.rarity
from (values
  ('paint_midnight', 'rare'),
  ('paint_emerald', 'rare'),
  ('paint_ruby', 'rare'),
  ('paint_sapphire', 'epic'),
  ('paint_lava', 'rare'),
  ('paint_pulse', 'epic'),
  ('paint_aurora', 'epic'),
  ('paint_prism', 'legendary'),
  ('whl_lime', 'rare'),
  ('whl_flame', 'epic'),
  ('whl_ice', 'epic'),
  ('whl_rainbow', 'legendary'),
  ('glow_orange', 'rare'),
  ('glow_cyan', 'rare'),
  ('smoke_white', 'common'),
  ('smoke_pink', 'common'),
  ('smoke_blue', 'rare'),
  ('smoke_green', 'rare'),
  ('smoke_purple', 'rare'),
  ('smoke_red', 'rare'),
  ('smoke_gold', 'epic'),
  ('smoke_fire', 'epic'),
  ('smoke_rainbow', 'legendary'),
  ('flag_jp', 'common'),
  ('flag_fr', 'common'),
  ('flag_it', 'common'),
  ('flag_de', 'common'),
  ('flag_nl', 'common'),
  ('flag_ie', 'common'),
  ('flag_se', 'common'),
  ('flag_us', 'rare'),
  ('flag_uk', 'rare'),
  ('flag_check', 'rare')
) as v (id, rarity) where public.shop_items.id = v.id;

alter table public.loadouts add column if not exists smoke text not null default 'smoke_match' references public.shop_items (id);
alter table public.loadouts add column if not exists flag text not null default 'flag_none' references public.shop_items (id);

-- Box items can never be bought directly.
create or replace function public.buy_item(p_item text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  it record;
  have integer;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no profile'; end if;
  select * into it from public.shop_items where id = p_item;
  if not found then raise exception 'unknown item'; end if;
  if it.box_only then raise exception 'this item only comes from Drift Boxes'; end if;
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  select coins into have from public.wallets where user_id = uid for update;
  if it.cost = 0 or exists (select 1 from public.unlocks where user_id = uid and item_id = p_item) then
    return jsonb_build_object('coins', have, 'item', p_item, 'already_owned', true);
  end if;
  if have < it.cost then raise exception 'not enough Drift Coins'; end if;
  update public.wallets set coins = coins - it.cost where user_id = uid;
  insert into public.unlocks (user_id, item_id) values (uid, p_item);
  return jsonb_build_object('coins', have - it.cost, 'item', p_item, 'already_owned', false);
end $$;
revoke all on function public.buy_item(text) from public, anon;
grant execute on function public.buy_item(text) to authenticated;

-- Opens one Drift Box: takes the coins, rolls 2 items on the server, prefers items you do not own, and pays coins back for duplicates.
create or replace function public.open_box(p_tier text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  price integer;
  odds numeric[];
  have integer;
  n integer;
  r numeric;
  acc numeric;
  k integer;
  rar text;
  pick text;
  dup boolean;
  refund integer;
  total_refund integer := 0;
  got text[] := '{}';
  res jsonb := '[]'::jsonb;
  rarities text[] := array['common','rare','epic','legendary'];
  refunds integer[] := array[60, 180, 600, 2500];
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no profile'; end if;
  price := case p_tier
    when 'dust' then 500
    when 'heat' then 2500
    when 'inferno' then 10000
    else null end;
  odds := case p_tier
    when 'dust' then array[70, 25, 4.5, 0.5]::numeric[]
    when 'heat' then array[0, 70, 27, 3]::numeric[]
    when 'inferno' then array[0, 0, 85, 15]::numeric[]
    else null end;
  if price is null then raise exception 'unknown box'; end if;
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  select coins into have from public.wallets where user_id = uid for update;
  if have < price then raise exception 'not enough Drift Coins'; end if;
  update public.wallets set coins = coins - price where user_id = uid;
  for n in 1..2 loop
    r := random() * 100;
    acc := 0;
    rar := 'common';
    for k in 1..4 loop
      if odds[k] > 0 then
        acc := acc + odds[k];
        rar := rarities[k];
        if r < acc then exit; end if;
      end if;
    end loop;
    select si.id into pick from public.shop_items si
      where si.box_only and si.rarity = rar and si.id <> all (got)
        and not exists (select 1 from public.unlocks u where u.user_id = uid and u.item_id = si.id)
      order by random() limit 1;
    dup := false;
    if pick is null then
      dup := true;
      select si.id into pick from public.shop_items si where si.box_only and si.rarity = rar order by random() limit 1;
    end if;
    refund := 0;
    if dup then
      refund := refunds[array_position(rarities, rar)];
      total_refund := total_refund + refund;
    else
      insert into public.unlocks (user_id, item_id) values (uid, pick) on conflict do nothing;
    end if;
    got := got || pick;
    res := res || jsonb_build_object('id', pick, 'rarity', rar, 'duplicate', dup, 'refund', refund);
  end loop;
  if total_refund > 0 then update public.wallets set coins = coins + total_refund where user_id = uid; end if;
  return jsonb_build_object('coins', have - price + total_refund, 'items', res);
end $$;
revoke all on function public.open_box(text) from public, anon;
grant execute on function public.open_box(text) to authenticated;

-- Saving a car now includes smoke and flag. The old 9-argument set_loadout stays so nothing breaks while the new game rolls out.
create or replace function public.set_loadout_v2(p_paint text, p_flame text, p_exhaust text, p_spoiler text, p_wheels text, p_glow text, p_smoke text, p_flag text, p_side text, p_top text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no profile'; end if;
  perform public.require_owned(uid, p_paint, 'paint');
  perform public.require_owned(uid, p_flame, 'flame');
  perform public.require_owned(uid, p_exhaust, 'exhaust');
  perform public.require_owned(uid, p_spoiler, 'spoiler');
  perform public.require_owned(uid, p_wheels, 'wheels');
  perform public.require_owned(uid, p_glow, 'glow');
  perform public.require_owned(uid, p_smoke, 'smoke');
  perform public.require_owned(uid, p_flag, 'flag');
  p_side := coalesce(p_side, '');
  p_top := coalesce(p_top, '');
  if (p_side <> '' and p_side not like 'data:image/png;base64,%') or (p_top <> '' and p_top not like 'data:image/png;base64,%') then
    raise exception 'bad drawing';
  end if;
  if length(p_side) >= 90000 or length(p_top) >= 90000 then raise exception 'drawing too big'; end if;
  insert into public.loadouts (user_id, car, paint, flame, exhaust, spoiler, wheels, glow, smoke, flag, decal_side, decal_top, updated_at)
  values (uid, 'car_hatch', p_paint, p_flame, p_exhaust, p_spoiler, p_wheels, p_glow, p_smoke, p_flag, p_side, p_top, now())
  on conflict (user_id) do update set car = 'car_hatch', paint = excluded.paint, flame = excluded.flame,
    exhaust = excluded.exhaust, spoiler = excluded.spoiler, wheels = excluded.wheels, glow = excluded.glow,
    smoke = excluded.smoke, flag = excluded.flag, decal_side = excluded.decal_side, decal_top = excluded.decal_top, updated_at = now();
end $$;
revoke all on function public.set_loadout_v2(text, text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.set_loadout_v2(text, text, text, text, text, text, text, text, text, text) to authenticated;
