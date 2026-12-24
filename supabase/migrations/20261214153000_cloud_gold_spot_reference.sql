-- Cloud XAU/USD SPOT reference snapshots. NOT HFM XAUUSDc quotes or broker candles.
-- Fixed-cost-free data path: Supabase pg_cron + pg_net + free spot-price API.
-- No exposed write function, no user account/trade data and no broker orders.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create extension if not exists pg_net;
create extension if not exists pg_cron;

create table if not exists public.cloud_gold_spot_quotes (
  provider text not null default 'gold-api.com'
    check (provider = 'gold-api.com'),
  symbol text not null default 'XAU/USD'
    check (symbol = 'XAU/USD'),
  price_usd_oz numeric(15,5) not null
    check (price_usd_oz between 100 and 100000),
  observed_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key(provider,observed_at)
);
create index if not exists cloud_gold_spot_quotes_recent_idx
 on public.cloud_gold_spot_quotes(observed_at desc);
alter table public.cloud_gold_spot_quotes enable row level security;
revoke all on public.cloud_gold_spot_quotes from anon, authenticated;
grant select on public.cloud_gold_spot_quotes to authenticated;
drop policy if exists "Read shared cloud spot references" on public.cloud_gold_spot_quotes;
create policy "Read shared cloud spot references"
 on public.cloud_gold_spot_quotes for select to authenticated using (true);

create table if not exists private.cloud_gold_pending_requests (
  request_id bigint primary key,
  requested_at timestamptz not null default now()
);
revoke all on private.cloud_gold_pending_requests from public, anon, authenticated;

-- Runs as the Supabase cron-owned postgres role, never exposed over Data API.
-- Response is asynchronous: each run harvests previous HTTP responses, then
-- submits exactly one new sample request. Skips missing/old/invalid quotes.
create or replace function private.poll_cloud_gold_spot()
returns void language plpgsql security invoker
set search_path = ''
as $function$
declare
  pending record;
  resp record;
  payload jsonb;
  quote_price numeric;
  observed timestamptz;
  rid bigint;
begin
  for pending in
    select request_id,requested_at
      from private.cloud_gold_pending_requests
      where requested_at <= now() - interval '6 seconds'
      order by requested_at asc limit 15
  loop
    select status_code,content,timed_out,error_msg
      into resp from net._http_response
      where id=pending.request_id;
    if found then
      begin
        if resp.status_code=200 and not coalesce(resp.timed_out,false)
           and resp.content is not null then
          payload := resp.content::jsonb;
          if payload->>'symbol' = 'XAU'
             and (payload->>'currency' is null or payload->>'currency'='USD') then
            quote_price := (payload->>'price')::numeric;
            observed := (payload->>'updatedAt')::timestamptz;
            if quote_price between 100 and 100000
               and observed >= now()-interval '15 minutes'
               and observed <= now()+interval '30 seconds' then
              insert into public.cloud_gold_spot_quotes
                (provider,symbol,price_usd_oz,observed_at)
                values ('gold-api.com','XAU/USD',quote_price,observed)
                on conflict (provider,observed_at) do nothing;
            end if;
          end if;
        end if;
      exception when others then
        -- Source is external/untrusted; never promote malformed quotes.
        null;
      end;
      delete from private.cloud_gold_pending_requests
        where request_id=pending.request_id;
    elsif pending.requested_at < now()-interval '3 minutes' then
      delete from private.cloud_gold_pending_requests
        where request_id=pending.request_id;
    end if;
  end loop;
  delete from public.cloud_gold_spot_quotes
   where received_at < now()-interval '45 days';
  -- Fixed endpoint, no dynamic user-provided URL or secrets in network job.
  select net.http_get(
    url:='https://api.gold-api.com/price/XAU',
    headers:='{"Accept":"application/json"}'::jsonb,
    timeout_milliseconds:=8000
  ) into rid;
  insert into private.cloud_gold_pending_requests(request_id)
    values(rid) on conflict do nothing;
end;
$function$;
revoke all on function private.poll_cloud_gold_spot() from public,anon,authenticated;

-- One 5-minute job, no Vercel Pro/always-running computer required.
select cron.schedule('market_gold_spot_5min','*/5 * * * *',
  'select private.poll_cloud_gold_spot();');
