-- Drift Boxes, one car for everyone, tyre smoke and flags.
-- RUN THIS BEFORE (or together with) the game update that uses it. Nothing here changes how any existing item or loadout works.
-- The server rolls every box, so players cannot pick or fake what they get. Odds and prices match src/catalog.js (tests check this).

alter table public.shop_items drop constraint if exists shop_items_kind_check;
alter table public.shop_items add constraint shop_items_kind_check check (kind in ('car','paint','flame','exhaust','spoiler','wheels','glow','smoke','flag'));
alter table public.shop_items add column if not exists box_only boolean not null default false;
alter table public.shop_items add column if not exists rarity text check (rarity in ('common','rare','epic','legendary'));

insert into public.shop_items (id, kind, name, cost) values
  ('paint_red', 'paint', 'Racing Red', 999999),
  ('paint_orange', 'paint', 'Sunset Orange', 999999),
  ('paint_yellow', 'paint', 'Lemon', 999999),
  ('paint_green', 'paint', 'Lime', 999999),
  ('paint_teal', 'paint', 'Teal', 999999),
  ('paint_blue', 'paint', 'Royal Blue', 999999),
  ('paint_white', 'paint', 'Snow', 999999),
  ('paint_black', 'paint', 'Coal', 999999),
  ('paint_violet', 'paint', 'Violet', 999999),
  ('paint_sky', 'paint', 'Sky Blue', 999999),
  ('paint_maroon', 'paint', 'Maroon', 999999),
  ('paint_forest', 'paint', 'Forest', 999999),
  ('paint_lilac', 'paint', 'Lilac', 999999),
  ('paint_matte', 'paint', 'Matte Black', 999999),
  ('paint_mint', 'paint', 'Matte Mint', 999999),
  ('paint_navy', 'paint', 'Matte Navy', 999999),
  ('paint_sand', 'paint', 'Desert Sand', 999999),
  ('paint_rose', 'paint', 'Rose Gold', 999999),
  ('paint_gunmetal', 'paint', 'Gunmetal', 999999),
  ('paint_orchid', 'paint', 'Orchid', 999999),
  ('paint_ocean', 'paint', 'Ocean Teal', 999999),
  ('paint_candy', 'paint', 'Candy Purple', 999999),
  ('paint_pearl', 'paint', 'Pearl White', 999999),
  ('paint_gold', 'paint', 'Gold Leaf', 999999),
  ('paint_bronze', 'paint', 'Bronze', 999999),
  ('paint_neon', 'paint', 'Neon Lime', 999999),
  ('paint_burgundy', 'paint', 'Burgundy Metal', 999999),
  ('paint_sunburst', 'paint', 'Sunburst', 999999),
  ('paint_midnight', 'paint', 'Midnight Metal', 999999),
  ('paint_emerald', 'paint', 'Emerald', 999999),
  ('paint_ruby', 'paint', 'Ruby', 999999),
  ('paint_lava', 'paint', 'Lava Flow', 999999),
  ('paint_tide', 'paint', 'Ocean Tide', 999999),
  ('paint_chrome', 'paint', 'Chrome', 999999),
  ('paint_sapphire', 'paint', 'Sapphire', 999999),
  ('paint_obsidian', 'paint', 'Obsidian', 999999),
  ('paint_rosechrome', 'paint', 'Rose Chrome', 999999),
  ('paint_pulse', 'paint', 'Neon Pulse', 999999),
  ('paint_aurora', 'paint', 'Aurora', 999999),
  ('paint_sunset', 'paint', 'Sunset Fade', 999999),
  ('paint_toxicwave', 'paint', 'Toxic Wave', 999999),
  ('paint_goldchrome', 'paint', 'Gold Chrome', 999999),
  ('paint_galaxy', 'paint', 'Galaxy', 999999),
  ('paint_prism', 'paint', 'Prism', 999999),
  ('exh_dual', 'exhaust', 'Chrome Duals', 999999),
  ('exh_trio', 'exhaust', 'Triple Pipes', 999999),
  ('exh_side', 'exhaust', 'Side Pipes', 999999),
  ('exh_center', 'exhaust', 'Centre Exit', 999999),
  ('exh_quad', 'exhaust', 'Quad Tips', 999999),
  ('exh_mega', 'exhaust', 'Megaphone', 999999),
  ('exh_gold', 'exhaust', 'Gold Duals', 999999),
  ('exh_neon', 'exhaust', 'Neon Duals', 999999),
  ('exh_stack', 'exhaust', 'Smoke Stacks', 999999),
  ('exh_titan', 'exhaust', 'Burnt Titanium Quads', 999999),
  ('exh_rocket', 'exhaust', 'Rocket Nozzle', 999999),
  ('spo_lip', 'spoiler', 'Lip Spoiler', 999999),
  ('spo_duck', 'spoiler', 'Ducktail', 999999),
  ('spo_tall', 'spoiler', 'Tall Wing', 999999),
  ('spo_carbon', 'spoiler', 'Carbon GT Wing', 999999),
  ('spo_double', 'spoiler', 'Double Decker', 999999),
  ('spo_wide', 'spoiler', 'Wide Boy', 999999),
  ('spo_hoop', 'spoiler', 'Big Hoop', 999999),
  ('spo_swan', 'spoiler', 'Swan Neck GT', 999999),
  ('spo_triple', 'spoiler', 'Triple Decker', 999999),
  ('spo_neon', 'spoiler', 'Neon Blade', 999999),
  ('spo_gold', 'spoiler', 'Gold Wing', 999999),
  ('spo_rainbow', 'spoiler', 'Spectrum Wing', 999999),
  ('whl_black', 'wheels', 'Blackout', 999999),
  ('whl_white', 'wheels', 'White Dish', 999999),
  ('whl_sport', 'wheels', 'Chrome Five-Spoke', 999999),
  ('whl_red', 'wheels', 'Red Racers', 999999),
  ('whl_gold', 'wheels', 'Gold Mesh', 999999),
  ('whl_blue', 'wheels', 'Neon Blue', 999999),
  ('whl_pink', 'wheels', 'Neon Pink', 999999),
  ('whl_lime', 'wheels', 'Neon Lime', 999999),
  ('whl_purple', 'wheels', 'Neon Purple', 999999),
  ('whl_bronze', 'wheels', 'Bronze Mesh', 999999),
  ('whl_flame', 'wheels', 'Hot Rims', 999999),
  ('whl_ice', 'wheels', 'Ice Blades', 999999),
  ('whl_chrome', 'wheels', 'Mirror Chrome', 999999),
  ('whl_star', 'wheels', 'Starburst', 999999),
  ('whl_target', 'wheels', 'Bullseye', 999999),
  ('whl_rainbow', 'wheels', 'Spectrum', 999999),
  ('glow_white', 'glow', 'Ice White', 999999),
  ('glow_yellow', 'glow', 'Lemon Glow', 999999),
  ('glow_lime', 'glow', 'Lime Glow', 999999),
  ('glow_mint', 'glow', 'Mint Glow', 999999),
  ('glow_blue', 'glow', 'Blue Glow', 999999),
  ('glow_red', 'glow', 'Red Glow', 999999),
  ('glow_pink', 'glow', 'Pink Glow', 999999),
  ('glow_purple', 'glow', 'Purple Glow', 999999),
  ('glow_green', 'glow', 'Green Glow', 999999),
  ('glow_orange', 'glow', 'Ember Glow', 999999),
  ('glow_cyan', 'glow', 'Cyan Glow', 999999),
  ('glow_gold', 'glow', 'Gold Glow', 999999),
  ('glow_sunset', 'glow', 'Sunset Glow', 999999),
  ('glow_toxic', 'glow', 'Toxic Pulse', 999999),
  ('glow_police', 'glow', 'Police Lights', 999999),
  ('smoke_dust', 'smoke', 'Plain dust', 0),
  ('smoke_white', 'smoke', 'Ghost White', 999999),
  ('smoke_black', 'smoke', 'Tar Black', 999999),
  ('smoke_pink', 'smoke', 'Bubblegum', 999999),
  ('smoke_orange', 'smoke', 'Tangerine', 999999),
  ('smoke_yellow', 'smoke', 'Lemon Haze', 999999),
  ('smoke_cyan', 'smoke', 'Cyan Cloud', 999999),
  ('smoke_blood', 'smoke', 'Blood Red', 999999),
  ('smoke_blue', 'smoke', 'Ice Blue', 999999),
  ('smoke_green', 'smoke', 'Toxic', 999999),
  ('smoke_purple', 'smoke', 'Violet Haze', 999999),
  ('smoke_red', 'smoke', 'Red Mist', 999999),
  ('smoke_lime', 'smoke', 'Neon Lime', 999999),
  ('smoke_sakura', 'smoke', 'Sakura', 999999),
  ('smoke_gold', 'smoke', 'Gold Dust', 999999),
  ('smoke_fire', 'smoke', 'Ember', 999999),
  ('smoke_ocean', 'smoke', 'Deep Ocean', 999999),
  ('smoke_toxicwave', 'smoke', 'Acid Rain', 999999),
  ('smoke_galaxy', 'smoke', 'Nebula', 999999),
  ('smoke_rainbow', 'smoke', 'Rainbow Smoke', 999999),
  ('flag_none', 'flag', 'No flag', 0),
  ('flag_jp', 'flag', 'Japan', 999999),
  ('flag_fr', 'flag', 'France', 999999),
  ('flag_it', 'flag', 'Italy', 999999),
  ('flag_de', 'flag', 'Germany', 999999),
  ('flag_nl', 'flag', 'Netherlands', 999999),
  ('flag_ie', 'flag', 'Ireland', 999999),
  ('flag_se', 'flag', 'Sweden', 999999),
  ('flag_no', 'flag', 'Norway', 999999),
  ('flag_fi', 'flag', 'Finland', 999999),
  ('flag_dk', 'flag', 'Denmark', 999999),
  ('flag_ch', 'flag', 'Switzerland', 999999),
  ('flag_at', 'flag', 'Austria', 999999),
  ('flag_be', 'flag', 'Belgium', 999999),
  ('flag_pl', 'flag', 'Poland', 999999),
  ('flag_ua', 'flag', 'Ukraine', 999999),
  ('flag_hu', 'flag', 'Hungary', 999999),
  ('flag_ro', 'flag', 'Romania', 999999),
  ('flag_es', 'flag', 'Spain', 999999),
  ('flag_pt', 'flag', 'Portugal', 999999),
  ('flag_gr', 'flag', 'Greece', 999999),
  ('flag_tr', 'flag', 'Turkey', 999999),
  ('flag_in', 'flag', 'India', 999999),
  ('flag_mx', 'flag', 'Mexico', 999999),
  ('flag_ar', 'flag', 'Argentina', 999999),
  ('flag_ng', 'flag', 'Nigeria', 999999),
  ('flag_us', 'flag', 'USA', 999999),
  ('flag_uk', 'flag', 'United Kingdom', 999999),
  ('flag_ca', 'flag', 'Canada', 999999),
  ('flag_au', 'flag', 'Australia', 999999),
  ('flag_nz', 'flag', 'New Zealand', 999999),
  ('flag_br', 'flag', 'Brazil', 999999),
  ('flag_za', 'flag', 'South Africa', 999999),
  ('flag_kr', 'flag', 'South Korea', 999999),
  ('flag_check', 'flag', 'Chequered', 999999),
  ('flag_pride', 'flag', 'Rainbow Pride', 999999),
  ('flag_checkred', 'flag', 'Red Chequered', 999999),
  ('flag_pirate', 'flag', 'Jolly Roger', 999999),
  ('flag_victory', 'flag', 'Victory Lap', 999999)
on conflict (id) do update set kind = excluded.kind, name = excluded.name, cost = excluded.cost;

update public.shop_items set box_only = true, rarity = v.rarity
from (values
  ('paint_red', 'common'),
  ('paint_orange', 'common'),
  ('paint_yellow', 'common'),
  ('paint_green', 'common'),
  ('paint_teal', 'common'),
  ('paint_blue', 'common'),
  ('paint_white', 'common'),
  ('paint_black', 'common'),
  ('paint_violet', 'common'),
  ('paint_sky', 'common'),
  ('paint_maroon', 'common'),
  ('paint_forest', 'common'),
  ('paint_lilac', 'common'),
  ('paint_matte', 'common'),
  ('paint_mint', 'common'),
  ('paint_navy', 'common'),
  ('paint_sand', 'common'),
  ('paint_rose', 'common'),
  ('paint_gunmetal', 'common'),
  ('paint_orchid', 'common'),
  ('paint_ocean', 'common'),
  ('paint_candy', 'rare'),
  ('paint_pearl', 'rare'),
  ('paint_gold', 'rare'),
  ('paint_bronze', 'rare'),
  ('paint_neon', 'rare'),
  ('paint_burgundy', 'rare'),
  ('paint_sunburst', 'rare'),
  ('paint_midnight', 'rare'),
  ('paint_emerald', 'rare'),
  ('paint_ruby', 'rare'),
  ('paint_lava', 'rare'),
  ('paint_tide', 'rare'),
  ('paint_chrome', 'epic'),
  ('paint_sapphire', 'epic'),
  ('paint_obsidian', 'epic'),
  ('paint_rosechrome', 'epic'),
  ('paint_pulse', 'epic'),
  ('paint_aurora', 'epic'),
  ('paint_sunset', 'epic'),
  ('paint_toxicwave', 'epic'),
  ('paint_goldchrome', 'legendary'),
  ('paint_galaxy', 'legendary'),
  ('paint_prism', 'legendary'),
  ('exh_dual', 'common'),
  ('exh_trio', 'common'),
  ('exh_side', 'common'),
  ('exh_center', 'common'),
  ('exh_quad', 'rare'),
  ('exh_mega', 'rare'),
  ('exh_gold', 'rare'),
  ('exh_neon', 'rare'),
  ('exh_stack', 'epic'),
  ('exh_titan', 'epic'),
  ('exh_rocket', 'legendary'),
  ('spo_lip', 'common'),
  ('spo_duck', 'common'),
  ('spo_tall', 'common'),
  ('spo_carbon', 'rare'),
  ('spo_double', 'rare'),
  ('spo_wide', 'rare'),
  ('spo_hoop', 'rare'),
  ('spo_swan', 'epic'),
  ('spo_triple', 'epic'),
  ('spo_neon', 'epic'),
  ('spo_gold', 'epic'),
  ('spo_rainbow', 'legendary'),
  ('whl_black', 'common'),
  ('whl_white', 'common'),
  ('whl_sport', 'common'),
  ('whl_red', 'common'),
  ('whl_gold', 'rare'),
  ('whl_blue', 'rare'),
  ('whl_pink', 'rare'),
  ('whl_lime', 'rare'),
  ('whl_purple', 'rare'),
  ('whl_bronze', 'rare'),
  ('whl_flame', 'epic'),
  ('whl_ice', 'epic'),
  ('whl_chrome', 'epic'),
  ('whl_star', 'epic'),
  ('whl_target', 'epic'),
  ('whl_rainbow', 'legendary'),
  ('glow_white', 'common'),
  ('glow_yellow', 'common'),
  ('glow_lime', 'common'),
  ('glow_mint', 'common'),
  ('glow_blue', 'common'),
  ('glow_red', 'common'),
  ('glow_pink', 'rare'),
  ('glow_purple', 'rare'),
  ('glow_green', 'rare'),
  ('glow_orange', 'rare'),
  ('glow_cyan', 'rare'),
  ('glow_gold', 'rare'),
  ('glow_sunset', 'epic'),
  ('glow_toxic', 'epic'),
  ('glow_police', 'legendary'),
  ('smoke_white', 'common'),
  ('smoke_black', 'common'),
  ('smoke_pink', 'common'),
  ('smoke_orange', 'common'),
  ('smoke_yellow', 'common'),
  ('smoke_cyan', 'common'),
  ('smoke_blood', 'common'),
  ('smoke_blue', 'rare'),
  ('smoke_green', 'rare'),
  ('smoke_purple', 'rare'),
  ('smoke_red', 'rare'),
  ('smoke_lime', 'rare'),
  ('smoke_sakura', 'rare'),
  ('smoke_gold', 'epic'),
  ('smoke_fire', 'epic'),
  ('smoke_ocean', 'epic'),
  ('smoke_toxicwave', 'epic'),
  ('smoke_galaxy', 'epic'),
  ('smoke_rainbow', 'legendary'),
  ('flag_jp', 'common'),
  ('flag_fr', 'common'),
  ('flag_it', 'common'),
  ('flag_de', 'common'),
  ('flag_nl', 'common'),
  ('flag_ie', 'common'),
  ('flag_se', 'common'),
  ('flag_no', 'common'),
  ('flag_fi', 'common'),
  ('flag_dk', 'common'),
  ('flag_ch', 'common'),
  ('flag_at', 'common'),
  ('flag_be', 'common'),
  ('flag_pl', 'common'),
  ('flag_ua', 'common'),
  ('flag_hu', 'common'),
  ('flag_ro', 'common'),
  ('flag_es', 'common'),
  ('flag_pt', 'common'),
  ('flag_gr', 'common'),
  ('flag_tr', 'common'),
  ('flag_in', 'common'),
  ('flag_mx', 'common'),
  ('flag_ar', 'common'),
  ('flag_ng', 'common'),
  ('flag_us', 'rare'),
  ('flag_uk', 'rare'),
  ('flag_ca', 'rare'),
  ('flag_au', 'rare'),
  ('flag_nz', 'rare'),
  ('flag_br', 'rare'),
  ('flag_za', 'rare'),
  ('flag_kr', 'rare'),
  ('flag_check', 'rare'),
  ('flag_pride', 'rare'),
  ('flag_checkred', 'epic'),
  ('flag_pirate', 'epic'),
  ('flag_victory', 'legendary')
) as v (id, rarity) where public.shop_items.id = v.id;

-- Paints that used to be free are now Drift Box prizes. Anyone who is driving one right now keeps it.
insert into public.unlocks (user_id, item_id)
select l.user_id, l.paint from public.loadouts l join public.shop_items si on si.id = l.paint where si.box_only
on conflict do nothing;

alter table public.loadouts add column if not exists smoke text not null default 'smoke_dust' references public.shop_items (id);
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
  if public.is_guest() then raise exception 'create a free account first'; end if;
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

-- Rolls the items of one Drift Box for a player and returns them as JSON. No charge: open_box and claim_daily take payment or give it free.
-- It prefers items the player does not own yet and pays coins back for duplicates. Only other database functions can call it.
create or replace function public._roll_box(uid uuid, p_tier text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  odds numeric[];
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
  odds := case p_tier
    when 'dust' then array[70, 25, 4.5, 0.5]::numeric[]
    when 'heat' then array[0, 70, 27, 3]::numeric[]
    when 'inferno' then array[0, 0, 85, 15]::numeric[]
    else null end;
  if odds is null then raise exception 'unknown box'; end if;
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
  if total_refund > 0 then
    insert into public.wallets (user_id) values (uid) on conflict do nothing;
    update public.wallets set coins = coins + total_refund where user_id = uid;
  end if;
  return jsonb_build_object('items', res, 'refund', total_refund);
end $$;
revoke all on function public._roll_box(uuid, text) from public, anon, authenticated;

-- Opens one Drift Box: takes the coins, then rolls it.
create or replace function public.open_box(p_tier text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  price integer;
  have integer;
  rolled jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if public.is_guest() then raise exception 'create a free account first'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no profile'; end if;
  price := case p_tier
    when 'dust' then 500
    when 'heat' then 2500
    when 'inferno' then 10000
    else null end;
  if price is null then raise exception 'unknown box'; end if;
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  select coins into have from public.wallets where user_id = uid for update;
  if have < price then raise exception 'not enough Drift Coins'; end if;
  update public.wallets set coins = coins - price where user_id = uid;
  rolled := public._roll_box(uid, p_tier);
  return jsonb_build_object('coins', have - price + (rolled->>'refund')::integer, 'items', rolled->'items');
end $$;
revoke all on function public.open_box(text) from public, anon;
grant execute on function public.open_box(text) to authenticated;

-- Daily reward streak: one claim per UTC day. Day 1 a free Dust Box, days 2-6 100 coins, day 7 a free Heat Box, then round again.
-- Miss a day and the streak starts over at day 1.
create table if not exists public.daily_login (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  last_day date not null,
  streak integer not null check (streak between 1 and 7)
);
alter table public.daily_login enable row level security;
drop policy if exists "see own daily login" on public.daily_login;
create policy "see own daily login" on public.daily_login for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.get_daily()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  dl public.daily_login;
  nxt integer := 1;
  can boolean := true;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if public.is_guest() then raise exception 'create a free account first'; end if;
  select * into dl from public.daily_login where user_id = uid;
  if found then
    if dl.last_day = today then
      nxt := (dl.streak % 7) + 1;
      can := false;
    elsif dl.last_day = today - 1 then
      nxt := (dl.streak % 7) + 1;
    end if;
  end if;
  return jsonb_build_object('today', today, 'last_day', dl.last_day, 'streak', coalesce(dl.streak, 0), 'next', nxt, 'can_claim', can,
    'raced', exists (select 1 from public.daily_bests b where b.user_id = uid and b.day = today));
end $$;
revoke all on function public.get_daily() from public, anon;
grant execute on function public.get_daily() to authenticated;

create or replace function public.claim_daily()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  dl public.daily_login;
  d integer := 1;
  tier text;
  rolled jsonb;
  have integer;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if public.is_guest() then raise exception 'create a free account first'; end if;
  if not exists (select 1 from public.profiles where id = uid) then raise exception 'no profile'; end if;
  if not exists (select 1 from public.daily_bests b where b.user_id = uid and b.day = today) then raise exception 'finish a race today first'; end if;
  insert into public.wallets (user_id) values (uid) on conflict do nothing;
  select coins into have from public.wallets where user_id = uid for update;
  select * into dl from public.daily_login where user_id = uid for update;
  if found then
    if dl.last_day = today then raise exception 'already claimed today'; end if;
    if dl.last_day = today - 1 then d := (dl.streak % 7) + 1; end if;
  end if;
  insert into public.daily_login (user_id, last_day, streak) values (uid, today, d)
  on conflict (user_id) do update set last_day = excluded.last_day, streak = excluded.streak;
  tier := case d when 1 then 'dust' when 7 then 'heat' else null end;
  if tier is not null then
    rolled := public._roll_box(uid, tier);
    return jsonb_build_object('day', d, 'box', tier, 'coins', have + (rolled->>'refund')::integer, 'items', rolled->'items');
  end if;
  update public.wallets set coins = coins + 100 where user_id = uid;
  return jsonb_build_object('day', d, 'box', null, 'gained', 100, 'coins', have + 100, 'items', '[]'::jsonb);
end $$;
revoke all on function public.claim_daily() from public, anon;
grant execute on function public.claim_daily() to authenticated;

-- The leaderboard now also returns each driver's tyre smoke and flag, so rivals' cars show them.
drop function if exists public.get_leaderboard(date, integer);
create function public.get_leaderboard(p_day date, p_limit integer default 50)
returns table (rank bigint, user_id uuid, name text, time_ms integer,
               car text, paint text, flame text, exhaust text, spoiler text, wheels text, glow text, smoke text, flag text)
language sql
stable
security definer
set search_path = ''
as $$
  select rank() over (order by b.time_ms), b.user_id, p.name, b.time_ms,
         l.car, l.paint, l.flame, l.exhaust, l.spoiler, l.wheels, l.glow, l.smoke, l.flag
  from public.daily_bests b
  join public.profiles p on p.id = b.user_id
  join auth.users au on au.id = b.user_id and not coalesce(au.is_anonymous, false)
  left join public.loadouts l on l.user_id = b.user_id
  where b.day = p_day
  order by b.time_ms
  limit least(coalesce(p_limit, 50), 100);
$$;
grant execute on function public.get_leaderboard(date, integer) to anon, authenticated;

-- Players who are not signed in are not on the leaderboard. Their time stays in their own browser, and this tells them where it would place.
create or replace function public.rank_for_time(p_day date, p_time_ms integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('rank', count(*) filter (where b.time_ms < p_time_ms) + 1, 'total', count(*))
  from public.daily_bests b
  join auth.users au on au.id = b.user_id and not coalesce(au.is_anonymous, false)
  where b.day = p_day;
$$;
revoke all on function public.rank_for_time(date, integer) from public;
grant execute on function public.rank_for_time(date, integer) to anon, authenticated;

-- The server refuses to post a time for a guest (anonymous) session, and the old guest times are removed from the boards.
create or replace function public.no_guest_times()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_guest() then raise exception 'create a free account to post times'; end if;
  return new;
end $$;
drop trigger if exists daily_bests_no_guests on public.daily_bests;
create trigger daily_bests_no_guests before insert on public.daily_bests for each row execute function public.no_guest_times();
delete from public.daily_bests where user_id in (select id from auth.users where coalesce(is_anonymous, false));
delete from public.daily_runs where user_id in (select id from auth.users where coalesce(is_anonymous, false));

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
  if public.is_guest() then raise exception 'create a free account first'; end if;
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
