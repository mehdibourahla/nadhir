-- ONM publishes a valid Atom feed with zero entries when no warning is in force.
-- The feed's <updated> orders passes (watermark); the empty streak is timed on our clock,
-- since ONM rewrites the file only on publication and an unchanged empty feed keeps its <updated>.
create table public.onm_feed_state (
  singleton boolean primary key default true check (singleton),
  accepted_through timestamptz,
  empty_since timestamptz,
  empty_seen_at timestamptz
);
insert into public.onm_feed_state(singleton) values (true);
alter table public.onm_feed_state enable row level security;
revoke all on public.onm_feed_state from public, anon, authenticated, service_role;
grant select, update on public.onm_feed_state to service_role;

create or replace function public.supersede_onm_absent(_feed_cap_ids text[], _feed_sent timestamptz default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  _empty boolean := cardinality(_feed_cap_ids) = 0;
  _accepted timestamptz;
  _seen timestamptz;
  _stamped integer;
begin
  if _feed_cap_ids is null or (_empty and _feed_sent is null) then
    raise exception 'a supersession pass needs a feed listing and its timestamp' using errcode = '22023';
  end if;
  -- An undated listing cannot be ordered, but ONM still lists warnings: the empty streak ends.
  if _feed_sent is null then
    update public.onm_feed_state set empty_since = null, empty_seen_at = null where singleton;
    return 0;
  end if;
  _feed_sent := least(_feed_sent, clock_timestamp() + interval '5 minutes');

  select accepted_through, empty_seen_at into _accepted, _seen
    from public.onm_feed_state where singleton for update;
  if not _empty then
    update public.onm_feed_state set empty_since = null, empty_seen_at = null where singleton;
  end if;
  if _accepted > _feed_sent then
    return 0;
  end if;

  update public.onm_feed_state
     set accepted_through = _feed_sent,
         empty_since = case when _empty then coalesce(empty_since, _feed_sent) end,
         empty_seen_at = case when _empty then coalesce(empty_seen_at, clock_timestamp()) end
   where singleton;
  if _empty and (_seen is null or clock_timestamp() < _seen + interval '15 minutes') then
    return 0;
  end if;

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

create or replace function public.reset_onm_empty_series()
returns void
language sql
set search_path = ''
as $$
  update public.onm_feed_state set empty_since = null, empty_seen_at = null where singleton;
$$;

revoke all on function public.reset_onm_empty_series()
  from public, anon, authenticated, service_role;
grant execute on function public.reset_onm_empty_series()
  to service_role;
