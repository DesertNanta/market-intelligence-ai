-- Owner-scoped read-only Cloud Alert Audit Center.
-- Never return Telegram chat IDs, bot tokens, HTTP bodies, user IDs, provider
-- credentials or raw failure strings. The function receives no user_id argument.
-- RLS by auth.uid() is enforced explicitly inside SECURITY DEFINER.
create or replace function public.cloud_notification_history(p_limit integer default 40)
returns jsonb language sql stable security definer
set search_path = ''
as $fn$
with requester as (
  select auth.uid() as uid
), spot as (
  select observed_at,received_at,price_usd_oz
    from public.cloud_gold_spot_quotes
    where provider='gold-api.com'
    order by observed_at desc limit 1
), subscription as (
  select p.enabled,p.momentum_enabled from public.cloud_telegram_alert_prefs p
    join requester r on p.user_id=r.uid
), signals as (
  select ('gold-watch:'||w.id::text) as id,
    'GOLD_LEVEL'::text as category,
    case when w.direction='ABOVE' then 'Naik melewati ' else 'Turun melewati ' end
      || pg_catalog.to_char(w.target_price,'FM999999990.00') as title,
    case
      when o.state is not null then o.state
      when w.status='TRIGGERED' then 'TRIGGERED_NOT_QUEUED'
      else w.status
    end::text as status,
    pg_catalog.coalesce(w.triggered_at,w.created_at) as event_at,
    o.sent_at,o.queued_at,
    pg_catalog.coalesce(o.attempts,0)::integer as attempts,
    'Gold API spot · USD/oz'::text as source,
    case when o.state='SENT' then 'Telegram API mengonfirmasi penerimaan pesan.'
      when o.state='FAILED' then 'Pengiriman gagal; periksa pengaturan Telegram.'
      when w.status='TRIGGERED' and o.state is null
        then 'Level terpicu, tetapi tidak ada pesan tercatat dalam antrean (misalnya izin saat pemicu belum aktif atau riwayat antrean sudah dibersihkan).'
      when w.status='ACTIVE' then 'Masih menunggu persilangan sampel harga spot.'
      when w.status='CANCELLED' then 'Pantauan dibatalkan.'
      else 'Status pengiriman belum dikonfirmasi.' end::text as detail
   from public.cloud_gold_price_watches w
   join requester r on w.user_id=r.uid
   left join private.cloud_telegram_alert_outbox o on o.watch_id=w.id
   where w.created_at>=now()-interval '30 days'
  union all
  select ('momentum:'||o.id::text) as id,
    'GOLD_MOMENTUM'::text as category,
    case when o.label='WATCH_UP' then 'Momentum spot naik' else 'Momentum spot turun' end as title,
    o.state,o.source_observed_at as event_at,
    o.sent_at,o.queued_at,o.attempts::integer as attempts,
    'Gold API · riset, bukan sinyal entry'::text as source,
    case when o.state='SENT' then 'Telegram API mengonfirmasi penerimaan pesan.'
      when o.state='FAILED' then 'Pengiriman gagal; tidak ada transaksi.'
      else 'Pengiriman belum terkonfirmasi.' end::text as detail
  from private.cloud_gold_momentum_alert_outbox o
  join requester r on o.user_id=r.uid
  where o.queued_at>=now()-interval '30 days'
  union all
  select ('news:'||m.id::text) as id,
    'US_NEWS'::text as category,
    (m.kind||' · pengingat jadwal') as title,
    m.status,m.event_at,m.sent_at,m.created_at,
    m.attempts::integer as attempts,
    case m.source when 'BLS' then 'BLS · jadwal resmi saat dibuat'
      when 'BEA' then 'BEA · jadwal resmi saat dibuat'
      else 'Census · jadwal resmi saat dibuat' end as source,
    case when m.status='SENT' then 'Telegram API mengonfirmasi penerimaan pengingat.'
      when m.status='EXPIRED' then 'Jendela waktu pengingat terlewat.'
      when m.status='FAILED' then 'Pengingat gagal dikirim.'
      when m.status='CANCELLED' then 'Pengingat dibatalkan.'
      when m.status='ARMED' then 'Pengingat dijadwalkan; tanggal dapat berubah di sumber resmi.'
      else 'Status pengiriman sedang diproses.' end::text as detail
  from public.cloud_us_macro_reminders m
  join requester r on m.user_id=r.uid
  where m.created_at>=now()-interval '30 days'
), recent as (
  select id,category,title,status,event_at,sent_at,queued_at,attempts,source,detail
    from signals
    order by event_at desc,id desc
    limit pg_catalog.least(pg_catalog.greatest(pg_catalog.coalesce(p_limit,40),1),50)
), counts as (
  select count(*)::integer as total,
    count(*) filter(where status='SENT')::integer as sent,
    count(*) filter(where status in ('PENDING','INFLIGHT','RETRY'))::integer as processing,
    count(*) filter(where status in ('FAILED','EXPIRED','TRIGGERED_NOT_QUEUED'))::integer as attention,
    count(*) filter(where status in ('ACTIVE','ARMED'))::integer as armed
  from recent
), job_status as (
  select j.jobname, d.status,d.start_time
  from cron.job j
  left join lateral (
    select rd.status,rd.start_time
    from cron.job_run_details rd where rd.jobid=j.jobid
    order by rd.start_time desc limit 1
  ) d on true
  where j.jobname in (
    'market_gold_alert_cycle_1min',
    'market_gold_momentum_1min',
    'market_official_macro_reminders_1min'
  )
)
select case when (select uid from requester) is null then
    pg_catalog.jsonb_build_object('authenticated',false,'items','[]'::jsonb)
  else pg_catalog.jsonb_build_object(
    'authenticated',true,
    'generatedAt',now(),
    'privacy','OWNER_ONLY_NO_SECRETS',
    'deliverySemantics','SENT means Telegram API acknowledged the request, not that it was read on the device.',
    'spot',(
      select pg_catalog.jsonb_build_object(
        'observedAt',s.observed_at,'receivedAt',s.received_at,
        'priceUsdOz',s.price_usd_oz,
        'ageMinutes',pg_catalog.round((pg_catalog.extract(epoch from now()-s.observed_at)/60)::numeric,1),
        'fresh',s.observed_at>=now()-interval '4 minutes'
      ) from spot s
    ),
    'telegram',pg_catalog.jsonb_build_object(
      'enabled',pg_catalog.coalesce((select enabled from subscription),false),
      'momentumEnabled',pg_catalog.coalesce((select momentum_enabled from subscription),false)
    ),
    'summary',(select pg_catalog.to_jsonb(c) from counts c),
    'jobs',pg_catalog.coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'name',js.jobname,'status',pg_catalog.coalesce(js.status,'UNKNOWN'),
        'lastStartedAt',js.start_time
      ) order by js.jobname) from job_status js
    ),'[]'::jsonb),
    'items',pg_catalog.coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v) order by v.event_at desc,v.id desc)
      from recent v
    ),'[]'::jsonb)
  )
end;
$fn$;
revoke all on function public.cloud_notification_history(integer)
  from public,anon,authenticated;
grant execute on function public.cloud_notification_history(integer) to authenticated;
comment on function public.cloud_notification_history(integer)
  is 'Authenticated owner-only read-only notification audit. No secrets, chat IDs, request bodies or raw error strings.';
