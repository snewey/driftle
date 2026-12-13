-- One-time fresh start for the Drift Box update. Runs once (guarded by app_resets).
-- Wipes: owned items, saved cars, coins, daily reward streaks.
-- Keeps: accounts, driver names, leaderboard times and run history.
create table if not exists public.app_resets (
  id text primary key,
  done_at timestamptz not null default now()
);
alter table public.app_resets enable row level security; -- no policies: nobody but the server can read it

do $$
begin
  if not exists (select 1 from public.app_resets where id = 'fresh-start-2026-12') then
    delete from public.unlocks;
    delete from public.loadouts;
    delete from public.daily_login;
    update public.wallets set coins = 0, earned_total = 0;
    insert into public.app_resets (id) values ('fresh-start-2026-12');
  end if;
end $$;
