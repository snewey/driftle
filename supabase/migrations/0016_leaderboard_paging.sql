-- Leaderboard paging: the board can now be read 25 at a time (p_offset). Rank is still the true rank, not the position on the page.
drop function if exists public.get_leaderboard(date, integer);
drop function if exists public.get_leaderboard(date, integer, integer);
create function public.get_leaderboard(p_day date, p_limit integer default 50, p_offset integer default 0)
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
  order by b.time_ms, b.user_id
  limit least(coalesce(p_limit, 50), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;
grant execute on function public.get_leaderboard(date, integer, integer) to anon, authenticated;
