-- No more "daily coin limit reached". After the 10 paid finishes of a day, every extra finish pays a flat 40 coins
-- (no boost bonus). Patches the live submit_run in place so nothing else about it changes.
do $$
declare def text; marker text := E'update public.daily_stats set finishes = finishes + 1 where user_id = uid and day = p_day;\n  end if;';
begin
  def := pg_get_functiondef('public.submit_run(date,integer,integer[],text,text,integer)'::regprocedure);
  if position(marker in def) = 0 then raise exception 'submit_run changed: cannot patch'; end if;
  def := replace(def, marker, E'update public.daily_stats set finishes = finishes + 1 where user_id = uid and day = p_day;\n  else\n    c_finish := 40;\n  end if;');
  execute def;
end $$;
