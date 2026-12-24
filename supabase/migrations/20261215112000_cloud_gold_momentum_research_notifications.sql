-- Cloud Gold momentum monitoring: independent spot snapshots, NOT broker M1 bars.
-- Opt-in default OFF. Research WATCH labels never imply an executable BUY/SELL.
-- All SQL jobs run under postgres cron owner; private tables/functions are not API exposed.
alter table public.cloud_telegram_alert_prefs
  add column if not exists momentum_enabled boolean not null default false;
grant update(momentum_enabled) on public.cloud_telegram_alert_prefs to authenticated;

create table if not exists public.cloud_gold_momentum_state (
  id smallint primary key default 1 check(id=1),
  state text not null default 'WAIT'
    check(state in ('WAIT','WATCH_UP','WATCH_DOWN')),
  provider text not null default 'gold-api.com' check(provider='gold-api.com'),
  source_observed_at timestamptz,
  last_price numeric(15,5),
  change_pct numeric(9,5),
  sma5 numeric(15,5),
  sma20 numeric(15,5),
  sample_count smallint not null default 0,
  explanation text not null default 'Menunggu 21 sampel harga berurutan.',
  evaluated_at timestamptz not null default now()
);
insert into public.cloud_gold_momentum_state(id)
  values(1) on conflict(id) do nothing;
alter table public.cloud_gold_momentum_state enable row level security;
revoke all on public.cloud_gold_momentum_state from anon,authenticated;
grant select on public.cloud_gold_momentum_state to authenticated;
drop policy if exists "Authenticated can read shared Gold watch research" on public.cloud_gold_momentum_state;
create policy "Authenticated can read shared Gold watch research"
  on public.cloud_gold_momentum_state for select to authenticated using (true);

create table if not exists private.cloud_gold_momentum_alert_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_observed_at timestamptz not null,
  label text not null check(label in ('WATCH_UP','WATCH_DOWN')),
  body text not null check(length(body) between 1 and 1400),
  state text not null default 'PENDING'
    check(state in ('PENDING','INFLIGHT','RETRY','SENT','FAILED')),
  request_id bigint,
  requested_at timestamptz,
  queued_at timestamptz not null default now(),
  attempts smallint not null default 0 check(attempts between 0 and 3),
  sent_at timestamptz,
  last_error text,
  unique(user_id,source_observed_at,label)
);
create index if not exists cloud_gold_momentum_alert_queue_idx
  on private.cloud_gold_momentum_alert_outbox(state,queued_at);
create index if not exists cloud_gold_momentum_alert_user_idx
  on private.cloud_gold_momentum_alert_outbox(user_id,queued_at desc);
revoke all on private.cloud_gold_momentum_alert_outbox from public,anon,authenticated;

create or replace function private.evaluate_cloud_gold_momentum()
returns void language plpgsql security invoker set search_path = '' as $function$
declare
  row_item record;
  prices numeric[] := '{}'::numeric[];
  dates timestamptz[] := '{}'::timestamptz[];
  n integer;
  i integer;
  valid boolean := true;
  fast_avg numeric;
  slow_avg numeric;
  move_pct numeric;
  next_state text := 'WAIT';
  previous_state text;
  explanation_value text := 'Belum tersedia 21 sampel segar dengan interval maksimal 150 detik.';
  last_px numeric;
  last_at timestamptz;
begin
  for row_item in
    select price_usd_oz,observed_at
      from public.cloud_gold_spot_quotes
      where provider='gold-api.com'
      order by observed_at desc limit 21
  loop
    prices:=pg_catalog.array_append(prices,row_item.price_usd_oz);
    dates:=pg_catalog.array_append(dates,row_item.observed_at);
  end loop;
  n:=coalesce(pg_catalog.array_length(prices,1),0);
  if n=21 then
    last_px:=prices[1];
    last_at:=dates[1];
    if last_at<now()-interval '3 minutes' or
       last_at>now()+interval '30 seconds' then valid:=false; end if;
    for i in 1..20 loop
      if dates[i] <= dates[i+1] or
         dates[i]-dates[i+1]>interval '150 seconds' or
         prices[i] <= 100 or prices[i+1] <= 100 or
         pg_catalog.abs(prices[i]/prices[i+1]-1)>0.015 then
        valid:=false;
        exit;
      end if;
    end loop;
    if valid then
      select avg(x) into fast_avg
       from pg_catalog.unnest(prices[1:5]) x;
      select avg(x) into slow_avg
       from pg_catalog.unnest(prices[1:20]) x;
      move_pct:=(prices[1]/prices[21]-1)*100;
      if move_pct>=0.20 and fast_avg>slow_avg*1.0005
         and prices[1]>fast_avg then
         next_state:='WATCH_UP';
      elsif move_pct<=-0.20 and fast_avg<slow_avg*0.9995
         and prices[1]<fast_avg then
         next_state:='WATCH_DOWN';
      end if;
      explanation_value:=case
        when next_state='WATCH_UP' then
         'Kenaikan spot minimal 0,20% dalam 20 sampel; SMA5 > SMA20.'
        when next_state='WATCH_DOWN' then
         'Penurunan spot minimal 0,20% dalam 20 sampel; SMA5 < SMA20.'
        else 'Momentum referensi belum memenuhi ambang 0,20% dan konfirmasi SMA.'
        end;
    end if;
  end if;

  select state into previous_state
    from public.cloud_gold_momentum_state where id=1 for update;
  update public.cloud_gold_momentum_state
    set state=next_state,
        source_observed_at=last_at,
        last_price=case when valid and n=21 then last_px else null end,
        change_pct=case when valid and n=21 then pg_catalog.round(move_pct,5) else null end,
        sma5=case when valid and n=21 then pg_catalog.round(fast_avg,5) else null end,
        sma20=case when valid and n=21 then pg_catalog.round(slow_avg,5) else null end,
        sample_count=n,
        explanation=explanation_value,
        evaluated_at=now()
    where id=1;

  -- Only a *new* qualified transition may send a WATCH notification. No
  -- retroactive historical signal; do not notify on a stale or missing feed.
  if valid and n=21 and next_state<>'WAIT'
    and previous_state is distinct from next_state then
    insert into private.cloud_gold_momentum_alert_outbox
      (user_id,source_observed_at,label,body)
    select p.user_id,last_at,next_state,
      'Market Intelligence AI — GOLD SPOT RESEARCH' || E'\n' ||
      case when next_state='WATCH_UP' then 'WATCH_UP · momentum referensi naik'
        else 'WATCH_DOWN · momentum referensi turun' end || E'\n' ||
      'Gold API USD/oz: '||
        pg_catalog.to_char(last_px,'FM999999990.00')|| E'\n' ||
      'Perubahan 20 sampel: '||
        pg_catalog.to_char(move_pct,'FM999990.000') || '%' || E'\n' ||
      'Diamati: ' ||
        pg_catalog.to_char(last_at at time zone 'Asia/Makassar','YYYY-MM-DD HH24:MI')||
        ' WITA' || E'\n' ||
      'Ini BUKAN sinyal entry HFM, candle M15, atau perintah BUY/SELL. Periksa news, spread dan harga broker.'
    from public.cloud_telegram_alert_prefs p
    where p.enabled=true and p.momentum_enabled=true
      and not exists (
        select 1 from private.cloud_gold_momentum_alert_outbox o
        where o.user_id=p.user_id and o.queued_at>now()-interval '75 minutes')
      and (select count(*) from private.cloud_gold_momentum_alert_outbox o
        where o.user_id=p.user_id and o.queued_at >=date_trunc('day',now()))<3
    on conflict(user_id,source_observed_at,label) do nothing;
  end if;
end;
$function$;
revoke all on function private.evaluate_cloud_gold_momentum()
 from public,anon,authenticated;

create or replace function private.deliver_cloud_gold_momentum_alerts()
returns void language plpgsql security invoker set search_path = '' as $function$
declare
  job record;
  response_item record;
  bot_token text;
  delivered boolean;
  rid bigint;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(42781502) then return; end if;
  for job in
    select id,request_id,requested_at,attempts
    from private.cloud_gold_momentum_alert_outbox
    where state='INFLIGHT' and requested_at<now()-interval '8 seconds'
    order by requested_at limit 10
  loop
    select status_code,content,timed_out into response_item
      from net._http_response where id=job.request_id;
    if found then
      delivered:=false;
      begin
        delivered:=response_item.status_code=200 and
          not coalesce(response_item.timed_out,false) and
          (response_item.content::jsonb->>'ok')='true';
      exception when others then delivered:=false; end;
      update private.cloud_gold_momentum_alert_outbox
        set state=case when delivered then 'SENT'
             when job.attempts>=2 then 'FAILED' else 'RETRY' end,
          request_id=null,
          sent_at=case when delivered then now() else null end,
          last_error=case when delivered then null else 'Telegram delivery unconfirmed.' end
        where id=job.id and state='INFLIGHT';
    elsif job.requested_at<now()-interval '4 minutes' then
      update private.cloud_gold_momentum_alert_outbox
        set state=case when job.attempts>=2 then 'FAILED' else 'RETRY' end,
        request_id=null,last_error='No HTTP response; retry may duplicate a message.'
        where id=job.id and state='INFLIGHT';
    end if;
  end loop;

  select decrypted_secret into bot_token from vault.decrypted_secrets
    where name='market_telegram_bot_token' limit 1;
  if bot_token is null or
      bot_token !~ '^[0-9]{6,15}:[A-Za-z0-9_-]{30,}$' then return; end if;
  for job in
    select o.id,o.body,o.attempts,p.telegram_chat_id
    from private.cloud_gold_momentum_alert_outbox o
    join public.cloud_telegram_alert_prefs p on p.user_id=o.user_id
    where p.enabled=true and p.momentum_enabled=true and
      o.state in ('PENDING','RETRY') and o.attempts<2 and
      o.queued_at>now()-interval '2 hours' and
      (o.attempts=0 or o.requested_at<now()-interval '5 minutes')
    order by o.queued_at limit 2
  loop
    begin
      select net.http_post(
        url:='https://api.telegram.org/bot'||bot_token||'/sendMessage',
        headers:='{"Content-Type":"application/json"}'::jsonb,
        body:=pg_catalog.jsonb_build_object(
          'chat_id',job.telegram_chat_id,'text',job.body,
          'disable_web_page_preview',true),
        timeout_milliseconds:=8000
      ) into rid;
      update private.cloud_gold_momentum_alert_outbox
        set state='INFLIGHT',request_id=rid,requested_at=now(),
          attempts=attempts+1,last_error=null where id=job.id;
    exception when others then
      update private.cloud_gold_momentum_alert_outbox
        set state=case when attempts>=1 then 'FAILED' else 'RETRY' end,
        attempts=attempts+1,requested_at=now(),
        last_error='Network dispatch failed.' where id=job.id;
    end;
  end loop;
  delete from private.cloud_gold_momentum_alert_outbox
    where state in ('SENT','FAILED') and queued_at<now()-interval '30 days';
end;
$function$;
revoke all on function private.deliver_cloud_gold_momentum_alerts()
 from public,anon,authenticated;

-- Separate research cron isolates failures from the already proven
-- minute Gold spot price watch/Telegram alert cycle.
create or replace function private.run_cloud_gold_momentum_cycle()
returns void language plpgsql security invoker set search_path = '' as $function$
begin
  perform private.evaluate_cloud_gold_momentum();
  perform private.deliver_cloud_gold_momentum_alerts();
end;
$function$;
revoke all on function private.run_cloud_gold_momentum_cycle()
 from public,anon,authenticated;

select cron.schedule(
  'market_gold_momentum_1min',
  '* * * * *',
  'select private.run_cloud_gold_momentum_cycle();'
);
