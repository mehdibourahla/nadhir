alter table public.text_sources drop constraint text_sources_kind_check;
alter table public.text_sources add constraint text_sources_kind_check check (kind in ('telegram_public', 'facebook'));

insert into public.source_contracts (
  key, version, label, family, criticality, freshness_basis,
  cadence_minutes, warning_after_minutes, stale_after_minutes, max_fallback_age_minutes,
  expected_coverage, parser_version, dependency_keys, licence, attribution, owner,
  enabled, schedule_enabled, schedule_offset_minutes, execution_target,
  lease_seconds, max_attempts, retry_base_seconds, retry_window_minutes,
  overlap_minutes, replay_capability, replay_window_minutes
) values (
  'tariki_facebook', 1, 'Gendarmerie Nationale (Tariki) — Facebook page', 'official_text', 'supporting',
  'last_success_at',
  60, 180, 360, null,
  '{"kind":"poll"}'::jsonb, 'tariki-situation-v1', '{}', 'Public official Facebook page, attributed',
  'الدرك الوطني الجزائري — طريقي', 'Nadhir maintainers',
  true, true, 7, 'cloudflare',
  -- one run holds a 120 s Apify call and up to five 45 s model reads
  600, 3, 120, 30,
  10, 'none', null
);

insert into public.text_sources (key, label, kind, url, authority_tier, language, template)
values ('tariki_facebook', 'Gendarmerie Nationale (Tariki)', 'facebook',
        'https://www.facebook.com/tariki.GN', 'national', 'ar', null);
