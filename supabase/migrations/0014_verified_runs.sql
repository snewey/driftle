-- Server-checked runs. The Edge Function `verify-run` re-plays a run's recorded key presses through the game's physics on that
-- day's track, then records what it accepted in verified_runs (with the ghost it generated itself). submit_run then only accepts
-- a run that has a matching, unexpired verified_runs row (flag `require_verified_runs`), so made-up times and ghosts can't get in.
create table if not exists public.verified_runs (
  user_id uuid not null,
  day date not null,
  time_ms integer not null,
  digest text not null,                       -- sha256 of ghost || '|' || inputs
  expires_at timestamptz not null default now() + interval '10 minutes',
  primary key (user_id, day, digest)
);
alter table public.verified_runs enable row level security; -- no policies: only the server (service role / security definer) touches it

create table if not exists public.rejected_runs (
  id bigint generated always as identity primary key,
  user_id uuid,
  day text,
  claimed_ms integer,
  reason text,
  created_at timestamptz not null default now()
);
alter table public.rejected_runs enable row level security;

create table if not exists public.app_flags (
  key text primary key,
  on_ boolean not null default false
);
alter table public.app_flags enable row level security;
-- Starts OFF so the update can ship in steps; switch it on once real runs are passing verification:
--   update public.app_flags set on_ = true where key = 'require_verified_runs';
-- and off again in an emergency (e.g. players being rejected wrongly).
insert into public.app_flags (key, on_) values ('require_verified_runs', false) on conflict (key) do nothing;

do $mig$
declare
  def text;
  marker text := E'  if p_time_ms < 20000 or p_time_ms > 900000 then raise exception ''bad time''; end if;';
  extra text := E'  if coalesce((select on_ from public.app_flags where key = ''require_verified_runs''), false) then\n'
    || E'    v_digest := encode(sha256(convert_to(p_ghost || ''|'' || coalesce(p_inputs, ''''), ''UTF8'')), ''hex'');\n'
    || E'    delete from public.verified_runs where user_id = uid and day = p_day and time_ms = p_time_ms and digest = v_digest and expires_at > now();\n'
    || E'    if not found then raise exception ''run not verified''; end if;\n'
    || E'  end if;\n';
begin
  def := pg_get_functiondef('public.submit_run(date,integer,integer[],text,text,integer)'::regprocedure);
  if position('require_verified_runs' in def) > 0 then return; end if; -- already patched: running this twice must not add the check twice
  if position(marker in def) = 0 then raise exception 'submit_run changed: cannot patch'; end if;
  def := replace(def, marker, marker || E'\n' || extra);
  def := replace(def, E'declare\n  uid uuid := auth.uid();', E'declare\n  v_digest text;\n  uid uuid := auth.uid();');
  if position('v_digest text;' in def) = 0 then raise exception 'submit_run changed: cannot add variable'; end if;
  execute def;
end $mig$;

-- tidy expired rows now and then (called from the Edge Function path via submit_run is not needed; this keeps the table tiny)
create or replace function public._tidy_verified_runs() returns void language sql security definer set search_path = '' as $$
  delete from public.verified_runs where expires_at < now() - interval '1 day';
  delete from public.rejected_runs where created_at < now() - interval '30 days';
$$;
revoke all on function public._tidy_verified_runs() from public, anon, authenticated;
