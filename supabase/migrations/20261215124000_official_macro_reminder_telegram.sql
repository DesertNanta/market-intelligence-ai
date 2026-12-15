-- Per-user, opt-in 30-minute US macro *schedule* reminders.
-- A reminder is created ONLY after authenticated server-side validation of
-- the event against the existing official-source calendar, and is not
-- a release result, a GOLD trade signal, or a broker order.
create table if not exists public.cloud_us_macro_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  event_id text not null check(length(event_id) between 8 and 180),
  kind text not null check(kind in ('CPI','PPI','NFP','PCE','GDP','RETAIL_SALES')),
  source text not null check(source in ('BLS','BEA','CENSUS')),
  event_at timestamptz not null,
  status text not null default 'ARMED'
    check(status in ('ARMED','INFLIGHT','RETRY','SENT','FAILED','EXPIRED','CANCELLED')),
  created_at timestamptz not null default now(),
  request_id bigint,
  requested_at timestamptz,
  attempts smallint not null default 0 check(attempts between 0 and 2),
  sent_at timestamptz,
  last_error text,
  unique(user_id,event_id),
  check(event_at >= '2025-01-01'::timestamptz)
);
create index if not exists cloud_us_macro_reminders_pending_idx
  on public.cloud_us_macro_reminders(status,event_at) where status in ('ARMED','RETRY','INFLIGHT');
create index if not exists cloud_us_macro_reminders_owner_idx
  on public.cloud_us_macro_reminders(user_id,event_at desc);
alter table public.cloud_us_macro_reminders enable row level security;
revoke all on public.cloud_us_macro_reminders from anon,authenticated;
grant select on public.cloud_us_macro_reminders to authenticated;
grant insert(user_id,event_id,kind,source,event_at,status) on public.cloud_us_macro_reminders to authenticated;
grant update(status) on public.cloud_us_macro_reminders to authenticated;
drop policy if exists "Macro reminder owner read" on public.cloud_us_macro_reminders;
create policy "Macro reminder owner read"
 on public.cloud_us_macro_reminders for select to authenticated
 using((select auth.uid())=user_id);
drop policy if exists "Macro reminder owner create" on public.cloud_us_macro_reminders;
create policy "Macro reminder owner create"
 on public.cloud_us_macro_reminders for insert to authenticated
 with check((select auth.uid())=user_id and status='ARMED'
   and event_at>now()+interval '30 minutes'
   and event_at<now()+interval '15 days');
drop policy if exists "Macro reminder owner cancel" on public.cloud_us_macro_reminders;
create policy "Macro reminder owner cancel"
 on public.cloud_us_macro_reminders for update to authenticated
 using((select auth.uid())=user_id and status='ARMED')
 with check((select auth.uid())=user_id and status='CANCELLED');

drop policy if exists "Macro reminder owner rearm" on public.cloud_us_macro_reminders;
create policy "Macro reminder owner rearm"
 on public.cloud_us_macro_reminders for update to authenticated
 using((select auth.uid())=user_id and status='CANCELLED')
 with check((select auth.uid())=user_id and status='ARMED'
   and event_at>now()+interval '30 minutes');

create or replace function private.deliver_official_macro_reminders()
returns void language plpgsql security invoker
set search_path = '' as $function$
declare
  job record;
  response_item record;
  token text;
  rid bigint;
  delivered boolean;
  msg text;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(42781522) then return; end if;

  -- Asynchronous Telegram acknowledgement from the previous cron iteration.
  for job in
    select id,request_id,requested_at,attempts
      from public.cloud_us_macro_reminders
      where status='INFLIGHT' and requested_at<now()-interval '7 seconds'
      order by requested_at limit 12
  loop
    select status_code,content,timed_out into response_item
      from net._http_response where id=job.request_id;
    if found then
      delivered:=false;
      begin
        delivered:=response_item.status_code=200
          and not pg_catalog.coalesce(response_item.timed_out,false)
          and (response_item.content::jsonb->>'ok')='true';
      exception when others then delivered:=false; end;
      update public.cloud_us_macro_reminders set
        status=case when delivered then 'SENT'
          when job.attempts>=2 then 'FAILED' else 'RETRY' end,
        sent_at=case when delivered then now() else null end,
        request_id=null,
        last_error=case when delivered then null else 'Telegram ACK not confirmed.' end
        where id=job.id and status='INFLIGHT';
    elsif job.requested_at<now()-interval '3 minutes' then
      update public.cloud_us_macro_reminders set
        status=case when job.attempts>=2 then 'FAILED' else 'RETRY' end,
        request_id=null,last_error='No Telegram response. Retried notice might duplicate.'
        where id=job.id and status='INFLIGHT';
    end if;
  end loop;

  update public.cloud_us_macro_reminders
    set status='EXPIRED',last_error='Reminder window passed; never send after release.'
    where status in ('ARMED','RETRY') and
      event_at <= now()+interval '10 minutes';

  select decrypted_secret into token from vault.decrypted_secrets
    where name='market_telegram_bot_token' limit 1;
  if token is null or token !~ '^[0-9]{6,15}:[A-Za-z0-9_-]{30,}$'
    then return; end if;

  for job in
    select r.id,r.user_id,r.kind,r.source,r.event_at,r.attempts,
      p.telegram_chat_id
    from public.cloud_us_macro_reminders r
    join public.cloud_telegram_alert_prefs p on p.user_id=r.user_id
    where r.status in ('ARMED','RETRY') and r.attempts<2
      and p.enabled=true
      and r.event_at<=now()+interval '30 minutes'
      and r.event_at>now()+interval '10 minutes'
      and (r.attempts=0 or r.requested_at<now()-interval '3 minutes')
      and (select count(*) from public.cloud_us_macro_reminders sent
        where sent.user_id=r.user_id and sent.status='SENT'
          and sent.sent_at >= now()-interval '24 hours')<5
    order by r.event_at,r.created_at limit 3
  loop
    msg:='⏰ MARKET INTELLIGENCE AI · NEWS REMINDER' || E'\n' ||
      job.kind || ' · jadwal AS yang sebelumnya terverifikasi' || E'\n' ||
      'Waktu rilis terjadwal: ' ||
        pg_catalog.to_char(job.event_at at time zone 'Asia/Makassar','DD Mon YYYY HH24:MI') ||
        ' WITA' || E'\n' ||
      'Sekitar 30 menit sebelum rilis (pengingat tidak presisi tick).' || E'\n' ||
      'Sumber jadwal: ' || job.source || E'\n' ||
      'Jadwal dapat berubah. Periksa situs resmi BLS / BEA / Census.' || E'\n' ||
      'Forecast dan aktual TIDAK diberikan oleh pengingat ini.' || E'\n' ||
      'Bukan sinyal BUY/SELL. Hindari entry otomatis saat news.';
    begin
      select net.http_post(
        url:='https://api.telegram.org/bot'||token||'/sendMessage',
        headers:='{"Content-Type":"application/json"}'::jsonb,
        body:=pg_catalog.jsonb_build_object(
          'chat_id',job.telegram_chat_id,
          'text',msg,'disable_web_page_preview',true
        ),timeout_milliseconds:=8000
      ) into rid;
      update public.cloud_us_macro_reminders
        set status='INFLIGHT',request_id=rid,
          requested_at=now(),attempts=attempts+1,last_error=null
        where id=job.id and status in ('ARMED','RETRY');
    exception when others then
      update public.cloud_us_macro_reminders set
        status=case when attempts>=1 then 'FAILED' else 'RETRY' end,
        attempts=attempts+1,requested_at=now(),
        last_error='Telegram network dispatch failed.'
        where id=job.id and status in ('ARMED','RETRY');
    end;
  end loop;
end;
$function$;
revoke all on function private.deliver_official_macro_reminders()
  from public,anon,authenticated;

-- New isolated task: cannot interfere with proven Gold level alerts.
select cron.schedule('market_official_macro_reminders_1min','* * * * *',
  'select private.deliver_official_macro_reminders();');
