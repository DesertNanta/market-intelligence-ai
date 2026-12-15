-- Cloud alert latency fix: one post-commit pg_net request per minute, combined with
-- previous response harvest, watch evaluation and Telegram dispatch in one transaction.
-- Gold API /price/XAU real-time endpoint is free, updates ~30 seconds,
-- published limit 6 requests/second. NO subscription or broker trading.
-- Source: https://gold-api.com/faqs
create index if not exists cloud_gold_spot_quotes_received_idx
  on public.cloud_gold_spot_quotes(received_at);

create or replace function private.run_cloud_gold_alert_cycle()
returns void language plpgsql security invoker
set search_path = ''
as $function$
begin
  -- The 1-minute-old HTTP reply is harvested here; this schedules the next
  -- asynchronous GET. Explicit source timestamps and existing unique constraint
  -- prevent duplicate snapshots and stale/upstream/future data promotion.
  perform private.poll_cloud_gold_spot();
  -- Evaluate only the persisted independent spot samples; this is not the
  -- broker's intrabar high/low or HFM XAUUSDc Bid/Ask.
  perform private.evaluate_cloud_gold_watches();
  -- The outbox is unique per watch and confirms Telegram HTTP ACK next run.
  perform private.deliver_cloud_gold_watch_telegram();
end;
$function$;

revoke all on function private.run_cloud_gold_alert_cycle()
  from public,anon,authenticated;

-- A single ordered job avoids racing three independent schedules. Old jobs
-- are unscheduled only AFTER the private replacement function is installed.
do $block$
declare job_name text;
begin
  foreach job_name in array array[
    'market_gold_spot_5min',
    'market_gold_watches_5min',
    'market_gold_telegram_5min'
  ] loop
    if exists (select 1 from cron.job where jobname=job_name) then
      perform cron.unschedule(job_name);
    end if;
  end loop;
end;
$block$;

select cron.schedule(
  'market_gold_alert_cycle_1min',
  '* * * * *',
  'select private.run_cloud_gold_alert_cycle();'
);
