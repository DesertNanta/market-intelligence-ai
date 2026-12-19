-- Private, owner-scoped Telegram alert preferences for existing cloud Gold price watches.
-- No real orders; spot reference only. Bot token is read from Supabase Vault at runtime.
-- Zero-cost pilot: does not call Twelve Data or consume unverified commodity entitlements.
create table if not exists public.cloud_telegram_alert_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  telegram_chat_id bigint not null check (telegram_chat_id between 1 and 999999999999999),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.cloud_telegram_alert_prefs enable row level security;
revoke all on public.cloud_telegram_alert_prefs from anon,authenticated;
grant select,insert on public.cloud_telegram_alert_prefs to authenticated;
grant update(telegram_chat_id,enabled) on public.cloud_telegram_alert_prefs to authenticated;
drop policy if exists "Owner reads Telegram alert preference" on public.cloud_telegram_alert_prefs;
create policy "Owner reads Telegram alert preference"
  on public.cloud_telegram_alert_prefs for select to authenticated
  using ((select auth.uid())=user_id);
drop policy if exists "Owner creates Telegram alert preference" on public.cloud_telegram_alert_prefs;
create policy "Owner creates Telegram alert preference"
  on public.cloud_telegram_alert_prefs for insert to authenticated
  with check ((select auth.uid())=user_id);
drop policy if exists "Owner updates Telegram alert preference" on public.cloud_telegram_alert_prefs;
create policy "Owner updates Telegram alert preference"
  on public.cloud_telegram_alert_prefs for update to authenticated
  using ((select auth.uid())=user_id)
  with check ((select auth.uid())=user_id);

create table if not exists private.cloud_telegram_alert_outbox (
  watch_id uuid primary key references public.cloud_gold_price_watches(id) on delete cascade,
  user_id uuid not null,
  body text not null check (length(body) between 1 and 1800),
  state text not null default 'PENDING'
    check (state in ('PENDING','INFLIGHT','RETRY','SENT','FAILED')),
  request_id bigint,
  requested_at timestamptz,
  queued_at timestamptz not null default now(),
  attempts smallint not null default 0 check (attempts between 0 and 4),
  sent_at timestamptz,
  last_error text
);
create index if not exists cloud_telegram_alert_outbox_state_idx
  on private.cloud_telegram_alert_outbox(state,queued_at);
revoke all on private.cloud_telegram_alert_outbox from public,anon,authenticated;

create or replace function private.deliver_cloud_gold_watch_telegram()
returns void language plpgsql security invoker set search_path='' as $function$
declare
  item record;
  response_row record;
  prefs record;
  bot_token text;
  rid bigint;
  delivered boolean;
begin
  -- Each scheduled task gets its own transaction lock. Overlap cannot double-send.
  if not pg_catalog.pg_try_advisory_xact_lock(42781501) then return; end if;

  -- Append new triggered watches once (one alert per level). Do not backfill
  -- historical triggered watches when someone enables Telegram later.
  insert into private.cloud_telegram_alert_outbox(watch_id,user_id,body)
  select w.id,w.user_id,
    'Market Intelligence AI — GOLD SPOT ALERT' || E'\n' ||
    case when w.direction='ABOVE' then 'Harga referensi naik melewati ' else
      'Harga referensi turun melewati ' end ||
    pg_catalog.to_char(w.target_price,'FM999999990.00') || ' USD' || E'\n' ||
    'Sampel Gold API: '||pg_catalog.to_char(w.triggered_price,'FM999999990.00')||
    ' USD · '||pg_catalog.to_char(w.triggered_at at time zone 'Asia/Makassar','YYYY-MM-DD HH24:MI')||
    ' WITA' || E'\n' ||
    'Bukan candle/spread HFM XAUUSDc. Bukan BUY/SELL broker. Verifikasi MT5 sebelum entry.'
  from public.cloud_gold_price_watches w
  join public.cloud_telegram_alert_prefs p on p.user_id=w.user_id
    and p.enabled is true
  where w.status='TRIGGERED'
    and w.triggered_at between now()-interval '25 minutes' and now()+interval '30 seconds'
  on conflict (watch_id) do nothing;

  -- Confirm responses asynchronously before declaring delivery.
  for item in select watch_id,request_id,requested_at,attempts
    from private.cloud_telegram_alert_outbox
    where state='INFLIGHT' order by requested_at limit 15
  loop
    if item.requested_at > now()-interval '8 seconds' then continue; end if;
    select status_code,content,timed_out,error_msg into response_row
      from net._http_response where id=item.request_id;
    if found then
      delivered:=false;
      begin
        delivered:=response_row.status_code=200 and
          not coalesce(response_row.timed_out,false) and
          (response_row.content::jsonb->>'ok')='true';
      exception when others then
        delivered:=false;
      end;
      update private.cloud_telegram_alert_outbox
       set state=case when delivered then 'SENT'
         when item.attempts>=3 then 'FAILED' else 'RETRY' end,
         sent_at=case when delivered then now() else null end,
         last_error=case when delivered then null else 'Telegram delivery failed or declined.' end,
         request_id=null
       where watch_id=item.watch_id and state='INFLIGHT';
    elsif item.requested_at < now()-interval '4 minutes' then
      -- Lost HTTP response may cause one retry; never claim a delivery success.
      update private.cloud_telegram_alert_outbox
       set state=case when item.attempts>=3 then 'FAILED' else 'RETRY' end,
           last_error='Telegram response missing; retry may duplicate a prior delivery.',
           request_id=null
       where watch_id=item.watch_id and state='INFLIGHT';
    end if;
  end loop;
  -- Fail closed before any network send when bot token is absent or malformed.
  select decrypted_secret into bot_token from vault.decrypted_secrets
   where name='market_telegram_bot_token' limit 1;
  if bot_token is null or bot_token !~ '^[0-9]{6,15}:[A-Za-z0-9_-]{30,}$'
    then return; end if;

  -- Send at most 4 alerts per 5-minute cycle, only while owner opted in.
  for item in
    select o.watch_id,o.body,o.attempts,p.telegram_chat_id
      from private.cloud_telegram_alert_outbox o
      join public.cloud_telegram_alert_prefs p on p.user_id=o.user_id
      where p.enabled is true and o.state in ('PENDING','RETRY')
        and o.attempts<3
        and o.queued_at >= now()-interval '2 hours'
        and (o.attempts=0 or o.requested_at < now()-interval '5 minutes')
      order by o.queued_at limit 4
  loop
    begin
      select net.http_post(
        url:='https://api.telegram.org/bot'||bot_token||'/sendMessage',
        headers:='{"Content-Type":"application/json"}'::jsonb,
        body:=pg_catalog.jsonb_build_object(
          'chat_id',item.telegram_chat_id,
          'text',item.body,
          'disable_web_page_preview',true),
        timeout_milliseconds:=8000) into rid;
      update private.cloud_telegram_alert_outbox
        set state='INFLIGHT',request_id=rid,requested_at=now(),
            attempts=attempts+1,last_error=null where watch_id=item.watch_id;
    exception when others then
      -- Do not store raw exception strings that could contain secret URLs.
      update private.cloud_telegram_alert_outbox
        set state=case when attempts>=2 then 'FAILED' else 'RETRY' end,
          attempts=attempts+1,requested_at=now(),last_error='Network dispatch failed.'
        where watch_id=item.watch_id;
    end;
  end loop;
  delete from private.cloud_telegram_alert_outbox
    where state in ('SENT','FAILED') and queued_at<now()-interval '30 days';
end;
$function$;
revoke all on function private.deliver_cloud_gold_watch_telegram()
  from public,anon,authenticated;

-- Existing watches fire +1 minute after sample; Telegram dispatch runs +2.
select cron.schedule('market_gold_telegram_5min','2-59/5 * * * *',
  'select private.deliver_cloud_gold_watch_telegram();');
