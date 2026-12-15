create table public.login_windows (
  client_hash text primary key,
  started_at timestamptz not null,
  attempts integer not null
);
alter table public.login_windows enable row level security;
revoke all on public.login_windows from public,anon,authenticated;
grant select,insert,update,delete on public.login_windows to service_role;

create function public.check_login_window(p_hash text) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  if random() < 0.01 then
    delete from public.login_windows where started_at < now() - interval '1 day';
  end if;
  insert into public.login_windows as w values (p_hash,now(),1)
  on conflict (client_hash) do update set
    attempts = case when w.started_at <= now()-interval '60 seconds' then 1 else w.attempts+1 end,
    started_at = case when w.started_at <= now()-interval '60 seconds' then now() else w.started_at end
  returning attempts into n;
  return n <= 15;
end $$;
revoke execute on function public.check_login_window(text) from public, anon, authenticated;
grant execute on function public.check_login_window(text) to service_role;
