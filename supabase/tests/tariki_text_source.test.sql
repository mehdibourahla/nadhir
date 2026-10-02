begin;
set local search_path=public,extensions;
select plan(10);

select is(
  (select family||'/'||criticality||'/'||cadence_minutes||'/'||overlap_minutes||'/'||warning_after_minutes||'/'||stale_after_minutes||'/'||execution_target||'/'||replay_capability||'/'||schedule_enabled||'/'||retry_window_minutes
   from source_contracts where key='tariki_facebook'),
  'official_text/supporting/60/10/180/360/cloudflare/none/true/60',
  'Tariki is an hourly official text contract without replay');
select is(
  (select label||'|'||kind||'|'||url||'|'||authority_tier||'|'||language||'|'||coalesce(template,'none')
   from text_sources where key='tariki_facebook' and enabled),
  'Gendarmerie Nationale (Tariki)|facebook|https://www.facebook.com/tariki.GN|national|ar|none',
  'the Gendarmerie page is a national Facebook text source');
select is((select count(*)::integer from source_health where key='tariki_facebook'),1,'Tariki appears on the health surface');

select public.enqueue_due_source_jobs(now(),'database');
select set_config('tariki.job',id::text,true),set_config('tariki.attempt',attempt_count::text,true)
  from public.claim_source_job('tariki-test','cloudflare','tariki_facebook');
select isnt(current_setting('tariki.job',true),null,'the scheduler hands Tariki to the cloudflare worker');

insert into admin_units(id,level,code,name_ar,name_fr,name_en,lat,lon) values
('19000000-0000-4000-8000-000000000001','wilaya','T11','تمنراست','Tamanrasset','Tamanrasset',22.8,5.5),
('19000000-0000-4000-8000-000000000002','commune','T1102','عين امقل','In Amguel','In Amguel',23.7,5.2);
insert into fire_clusters(id,short_id,state,first_detected_at,last_detected_at,lat,lon,commune_id) values
('19000000-0000-4000-8000-000000000003','DZTRK1','active','2026-09-29T22:00Z','2026-09-30T01:00Z',23.7,5.2,'19000000-0000-4000-8000-000000000002');

set local role service_role;
select set_config('tariki.doc',(write_text_source('tariki_facebook','documents',jsonb_build_array(jsonb_build_object(
  'text_source_id',(select id from text_sources where key='tariki_facebook'),'external_id','1669103155256284',
  'url','https://www.facebook.com/reel/1836289874194642/','published_at','2026-09-29T23:34:25Z','content_hash','tariki-1',
  'body','#تامنغست ⛔️طريق_مغلق الطريق الوطني رقم 01 في شطره الرابط بين قرية أراك وعين امقل')),
  current_setting('tariki.job')::uuid,current_setting('tariki.attempt')::integer)->0->>'id'),true);
select set_config('tariki.mention',(write_text_source('tariki_facebook','mentions',jsonb_build_array(jsonb_build_object(
  'document_id',current_setting('tariki.doc'),'text_source_id',(select id from text_sources where key='tariki_facebook'),
  'wilaya_id','19000000-0000-4000-8000-000000000001','commune_id','19000000-0000-4000-8000-000000000002',
  'place_text','الطريق الوطني رقم 01','kind','road','status','ongoing','fire_count',1,'as_of','2026-09-29T23:34:25Z',
  'precision','commune','evidence','الطريق الوطني رقم 01 في شطره الرابط بين قرية أراك وعين امقل','extractor','llm')),
  current_setting('tariki.job')::uuid,current_setting('tariki.attempt')::integer)->0->>'id'),true);

select is(write_text_source('tariki_facebook','apply_mention',jsonb_build_object(
  'mentionId',current_setting('tariki.mention'),
  'insert',jsonb_build_object('wilaya_id','19000000-0000-4000-8000-000000000001','commune_id','19000000-0000-4000-8000-000000000002',
    'kind','road','status','ongoing','precision','commune','authority_tier','national','place_text','الطريق الوطني رقم 01',
    'first_reported_at','2026-09-29T23:34:25Z','last_reported_at','2026-09-29T23:34:25Z','as_of','2026-09-29T23:34:25Z',
    'latest_mention_id',current_setting('tariki.mention'),'evidence','الطريق الوطني رقم 01 في شطره الرابط بين قرية أراك وعين امقل')),
  current_setting('tariki.job')::uuid,current_setting('tariki.attempt')::integer)->>'applied',
  'true','a Tariki road closure becomes an official incident');
select is((select kind||'/'||status from official_incidents where latest_mention_id=current_setting('tariki.mention')::uuid),
  'road/ongoing','the incident keeps the road kind and the reported state');

select throws_ok(
  format($$select write_text_source('tariki_facebook','confirm',
    '[{"mentionId":"%s","communeId":"19000000-0000-4000-8000-000000000002","asOf":"2026-09-29T23:34:25Z"}]',
    %L::uuid,%s)$$,current_setting('tariki.mention'),current_setting('tariki.job'),current_setting('tariki.attempt')),
  'P0001','confirmation_kind_mismatch','a Tariki road report cannot confirm a fire');
select set_config('tariki.fire',(write_text_source('tariki_facebook','mentions',jsonb_build_array(jsonb_build_object(
  'document_id',current_setting('tariki.doc'),'text_source_id',(select id from text_sources where key='tariki_facebook'),
  'wilaya_id','19000000-0000-4000-8000-000000000001','commune_id','19000000-0000-4000-8000-000000000002',
  'kind','vegetation','status','ongoing','fire_count',1,'as_of','2026-09-29T23:34:25Z',
  'precision','commune','evidence','حريق قرب عين امقل','extractor','llm')),
  current_setting('tariki.job')::uuid,current_setting('tariki.attempt')::integer)->0->>'id'),true);
select throws_ok(
  format($$select write_text_source('tariki_facebook','confirm',
    '[{"mentionId":"%s","communeId":"19000000-0000-4000-8000-000000000002","asOf":"2026-09-29T23:34:25Z"}]',
    %L::uuid,%s)$$,current_setting('tariki.fire'),current_setting('tariki.job'),current_setting('tariki.attempt')),
  'P0001','confirmation_source_mismatch','even a fire-kind Tariki mention cannot confirm a fire');
reset role;
select is((select confirmed_at from fire_clusters where id='19000000-0000-4000-8000-000000000003'),null,
  'the satellite fire in the same commune stays unconfirmed');

set local role service_role;
select set_config('dgpc.doc',(write_text_source('dgpc_telegram','documents',jsonb_build_array(jsonb_build_object(
  'text_source_id',(select id from text_sources where key='dgpc_telegram'),'external_id','DGPCDZ/tariki-test',
  'url','https://t.me/DGPCDZ/1','published_at','2026-09-29T23:40:00Z','content_hash','dgpc-t','body','حريق ببلدية عين امقل')))->0->>'id'),true);
select set_config('dgpc.mention',(write_text_source('dgpc_telegram','mentions',jsonb_build_array(jsonb_build_object(
  'document_id',current_setting('dgpc.doc'),'text_source_id',(select id from text_sources where key='dgpc_telegram'),
  'wilaya_id','19000000-0000-4000-8000-000000000001','commune_id','19000000-0000-4000-8000-000000000002',
  'kind','vegetation','status','ongoing','fire_count',1,'as_of','2026-09-29T23:40:00Z',
  'precision','commune','evidence','حريق ببلدية عين امقل','extractor','llm')))->0->>'id'),true);
select is(write_text_source('dgpc_telegram','confirm',jsonb_build_array(jsonb_build_object(
  'mentionId',current_setting('dgpc.mention'),'communeId','19000000-0000-4000-8000-000000000002','asOf','2026-09-29T23:40:00Z'))),
  '1'::jsonb,'Protection Civile still confirms the fire');
reset role;

select * from finish();
rollback;
