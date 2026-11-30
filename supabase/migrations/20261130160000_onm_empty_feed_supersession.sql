-- ONM publishes a valid Atom feed with zero entries when no warning is in force.
-- Every pass is dated by the feed's own <updated>, never by a bulletin's sent: one clock
-- for the watermark, so a listing republished after an empty feed revives its warnings.
-- A lone empty feed retires nothing; two distinct empty feeds 15 min apart in a row do.
create table public.onm_feed_state (
  singleton boolean primary key default true check (singleton),
  accepted_through timestamptz,
  empty_since timestamptz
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
  _empty_since timestamptz;
  _stamped integer;
begin
  if _feed_cap_ids is null or _feed_sent is null then
    raise exception 'a supersession pass needs a feed listing and its timestamp' using errcode = '22023';
  end if;
  _feed_sent := least(_feed_sent, clock_timestamp() + interval '5 minutes');

  update public.onm_feed_state
     set accepted_through = _feed_sent,
         empty_since = case when cardinality(_feed_cap_ids) = 0
                            then coalesce(empty_since, _feed_sent) end
   where singleton
     and (accepted_through is null or accepted_through <= _feed_sent)
  returning empty_since into _empty_since;
  if not found then
    return 0;
  end if;
  if cardinality(_feed_cap_ids) = 0 and _feed_sent < _empty_since + interval '15 minutes' then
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
