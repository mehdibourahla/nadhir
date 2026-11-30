-- ONM publishes a valid Atom feed with zero entries when no warning is in force:
-- a newer empty feed retires every live warning instead of being refused.
-- An empty feed adds no row, so max(sent) alone cannot refuse a later replay of an
-- older listing: the newest accepted listing time is kept as a watermark.
create table public.onm_feed_state (
  singleton boolean primary key default true check (singleton),
  accepted_through timestamptz
);
insert into public.onm_feed_state(singleton) values (true);
alter table public.onm_feed_state enable row level security;
revoke all on public.onm_feed_state from public, anon, authenticated, service_role;
grant select, update on public.onm_feed_state to service_role;

create or replace function public.supersede_onm_absent(_feed_cap_ids text[], _feed_sent timestamptz)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  _stamped integer;
begin
  if _feed_cap_ids is null or _feed_sent is null then
    raise exception 'a supersession pass needs a feed listing and its timestamp' using errcode = '22023';
  end if;
  if _feed_sent < greatest(
    (select max(sent) from public.onm_vigilance),
    (select accepted_through from public.onm_feed_state where singleton)
  ) then
    return 0;
  end if;
  update public.onm_feed_state set accepted_through = _feed_sent where singleton;
  update public.onm_vigilance
     set superseded_at = null
   where superseded_at is not null
     and cancelled_at is null
     and superseded_by is null
     and msg_type <> 'Cancel'
     and cap_id = any(_feed_cap_ids);
  update public.onm_vigilance
     set superseded_at = clock_timestamp()
   where superseded_at is null
     and cancelled_at is null
     and msg_type <> 'Cancel'
     and sent < _feed_sent
     and (expires is null or expires > clock_timestamp())
     and cap_id <> all(_feed_cap_ids);
  get diagnostics _stamped = row_count;
  return _stamped;
end;
$$;

revoke all on function public.supersede_onm_absent(text[], timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function public.supersede_onm_absent(text[], timestamptz)
  to service_role;
