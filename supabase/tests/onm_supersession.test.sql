begin;
set local search_path = public, extensions;
select plan(38);

insert into public.onm_vigilance(cap_id,title,event,severity,urgency,certainty,onset,expires,sent,area_desc) values
 ('sup-morning','Rain','Rain','Severe','Immediate','Observed',now(),now()+interval '6 hours',now()-interval '10 hours','A'),
 ('sup-kept','Rain','Rain','Severe','Immediate','Observed',now(),now()+interval '6 hours',now()-interval '3 hours','A'),
 ('sup-newer','Rain','Rain','Severe','Immediate','Observed',now(),now()+interval '6 hours',now()-interval '150 minutes','A'),
 ('sup-expired','Rain','Rain','Severe','Immediate','Observed',now()-interval '9 hours',now()-interval '1 hour',now()-interval '10 hours','A'),
 ('sup-open','Heat','Heat','Moderate','Immediate','Observed',null,null,now()-interval '10 hours','A');

create temp table t0 as select now() - interval '2 hours' as at;

select is(
  public.supersede_onm_absent(array['sup-kept','sup-newer'], (select at from t0)),
  2,
  'the newest feed retires the live warnings it no longer lists'
);
select ok((select superseded_at is not null from public.onm_vigilance where cap_id='sup-morning'),'replaced bulletin is superseded');
select ok((select superseded_at is not null from public.onm_vigilance where cap_id='sup-open'),'a warning without expiry is superseded too');
select ok((select superseded_at is null from public.onm_vigilance where cap_id='sup-kept'),'a bulletin still in the feed stays current');
select ok((select superseded_at is null from public.onm_vigilance where cap_id='sup-expired'),'an already expired bulletin keeps its own end');
select is(public.supersede_onm_absent(array['sup-kept','sup-newer'], (select at from t0)),0,'a second pass of the same feed stamps nothing');

select is(public.supersede_onm_absent(array['sup-morning'], (select at - interval '10 hours' from t0)),0,'a feed older than the last accepted feed changes nothing');
select ok((select superseded_at is not null from public.onm_vigilance where cap_id='sup-morning'),'an older feed never revives a replaced warning');
select ok((select superseded_at is null from public.onm_vigilance where cap_id='sup-kept'),'an older feed never retires a newer warning');

update public.onm_vigilance set superseded_at = now() where cap_id = 'sup-kept';
select public.supersede_onm_absent(array['sup-kept','sup-newer'], (select at from t0));
select ok((select superseded_at is null from public.onm_vigilance where cap_id='sup-kept'),'the newest feed revives a warning it lists again');

select throws_ok($$select public.supersede_onm_absent(null, now())$$,'22023',null,'a pass without a feed listing is refused');

select is(public.supersede_onm_absent(array[]::text[], (select at + interval '10 minutes' from t0)),0,'a lone empty feed retires nothing');
select is(public.supersede_onm_absent(array[]::text[], (select at + interval '10 minutes' from t0)),0,'the same empty feed re-read at once retires nothing');
update public.onm_feed_state set empty_seen_at = empty_seen_at - interval '10 minutes';
select is(public.supersede_onm_absent(array[]::text[], (select at + interval '10 minutes' from t0)),0,'the same empty feed seen again 10 minutes on retires nothing');
select ok((select superseded_at is null from public.onm_vigilance where cap_id='sup-kept'),'warnings stay live through a short empty streak');
update public.onm_feed_state set empty_seen_at = empty_seen_at - interval '6 minutes';
select is(public.supersede_onm_absent(array[]::text[], (select at + interval '10 minutes' from t0)),2,'the same empty <updated> seen again 16 minutes on retires every live warning');

select is(public.supersede_onm_absent(array['sup-kept','sup-newer'], (select at from t0)),0,'an older listing replayed after empty feeds changes nothing');
select ok((select superseded_at is not null from public.onm_vigilance where cap_id='sup-kept'),'a replayed older listing never revives what empty feeds retired');
select ok((select empty_since is null and empty_seen_at is null from public.onm_feed_state),'a listing refused by the watermark still ends the empty streak');

select public.supersede_onm_absent(array['sup-kept','sup-newer'], (select at + interval '40 minutes' from t0));
select ok((select bool_and(superseded_at is null) from public.onm_vigilance where cap_id in ('sup-kept','sup-newer')),'a newer feed republishing the same warnings revives them');

select public.supersede_onm_absent(array[]::text[], (select at + interval '50 minutes' from t0));
update public.onm_feed_state set empty_seen_at = empty_seen_at - interval '16 minutes';
select public.supersede_onm_absent(array['sup-kept','sup-newer'], (select at + interval '60 minutes' from t0));
select is(public.supersede_onm_absent(array[]::text[], (select at + interval '70 minutes' from t0)),0,'a listing between two empty feeds breaks the streak');
select ok((select empty_since = (select at + interval '70 minutes' from t0) from public.onm_feed_state),'the streak restarts at the next empty feed');

select is(public.supersede_onm_absent(array[]::text[], (select at + interval '65 minutes' from t0)),0,'an empty feed older than the watermark retires nothing');
select ok((select accepted_through = (select at + interval '70 minutes' from t0) and empty_since = (select at + interval '70 minutes' from t0) from public.onm_feed_state),'an empty feed older than the watermark moves neither the watermark nor the streak');

insert into public.onm_vigilance(cap_id,title,event,severity,urgency,certainty,onset,expires,sent,area_desc)
  select 'sup-late','Rain','Rain','Severe','Immediate','Observed',now(),now()+interval '6 hours',at + interval '100 minutes','A' from t0;
update public.onm_feed_state set empty_seen_at = empty_seen_at - interval '16 minutes';
select is(public.supersede_onm_absent(array[]::text[], (select at + interval '90 minutes' from t0)),2,'an empty feed 15 minutes into the streak retires the warnings it predates');
select ok((select superseded_at is null from public.onm_vigilance where cap_id='sup-late'),'a warning issued after the empty feed was generated stays live');
select ok((select superseded_at is null and expires < now() from public.onm_vigilance where cap_id='sup-expired'),'an expired warning keeps its own expiry, never a supersession stamp');

select public.supersede_onm_absent(array['sup-kept','sup-newer'], now() + interval '1 year');
select ok((select accepted_through <= clock_timestamp() + interval '5 minutes' from public.onm_feed_state),'a future feed timestamp is capped at five minutes ahead');
update public.onm_feed_state set accepted_through = accepted_through - interval '6 minutes';
create temp table t1 as select clock_timestamp() as at;
select public.supersede_onm_absent(array['sup-kept'], (select at from t1));
select ok((select accepted_through = (select at from t1) from public.onm_feed_state),'a normal feed is accepted once the capped timestamp has passed');

select throws_ok($$select public.supersede_onm_absent(array[]::text[], null)$$,'22023',null,'an undated empty feed is refused');
select public.supersede_onm_absent(array[]::text[], (select at + interval '1 minute' from t1));
update public.onm_feed_state set empty_seen_at = empty_seen_at - interval '16 minutes';
select is(public.supersede_onm_absent(array['sup-kept']),0,'an undated listing retires nothing');
select ok((select empty_since is null and empty_seen_at is null and accepted_through = (select at + interval '1 minute' from t1) from public.onm_feed_state),'an undated listing ends the empty streak and leaves the watermark');
select is(public.supersede_onm_absent(array[]::text[], (select at + interval '1 minute' from t1)),0,'an empty feed after an undated listing starts a new streak');

select public.supersede_onm_absent(array[]::text[], (select at + interval '2 minutes' from t1));
create temp table t2 as select accepted_through from public.onm_feed_state;
update public.onm_feed_state set empty_seen_at = empty_seen_at - interval '16 minutes';
select public.reset_onm_empty_series();
select ok((select empty_since is null and empty_seen_at is null and accepted_through = (select accepted_through from t2) from public.onm_feed_state),'a reset ends the empty streak and keeps the watermark');
select is(public.supersede_onm_absent(array[]::text[], (select at + interval '2 minutes' from t1)),0,'empty, reset, then empty 16 minutes on retires nothing');
select ok((select superseded_at is null from public.onm_vigilance where cap_id='sup-kept'),'a failed pass between empty feeds keeps warnings live');

set local role authenticated;
select throws_ok($$select public.supersede_onm_absent(array['x'], now())$$,'42501',null,'only the service role can supersede');
select throws_ok($$select public.reset_onm_empty_series()$$,'42501',null,'only the service role can reset the empty streak');
reset role;

select * from finish();
rollback;
