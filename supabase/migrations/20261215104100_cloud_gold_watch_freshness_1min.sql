-- Do not fire on old data: minute poll freshness and strict watch creation guard.
-- Both observed timestamps come from independent Gold API snapshots, not broker ticks.
create or replace function private.evaluate_cloud_gold_watches()
returns void language plpgsql security invoker
set search_path = ''
as $function$
declare
  newest record;
  previous record;
begin
  select price_usd_oz,observed_at into newest
    from public.cloud_gold_spot_quotes
    where provider='gold-api.com' order by observed_at desc limit 1;
  select price_usd_oz,observed_at into previous
    from public.cloud_gold_spot_quotes
    where provider='gold-api.com' order by observed_at desc offset 1 limit 1;
  if newest.observed_at is null or previous.observed_at is null or
     newest.observed_at < now()-interval '4 minutes' or
     previous.observed_at < now()-interval '7 minutes' or
     newest.observed_at - previous.observed_at > interval '5 minutes' then
    return;
  end if;
  update public.cloud_gold_price_watches
    set status='TRIGGERED',
        triggered_at=newest.observed_at,
        triggered_price=newest.price_usd_oz
    where status='ACTIVE'
      -- Never report a crossing from a sample recorded before this watch existed.
      and newest.observed_at >= created_at
      and (
      (direction='ABOVE' and previous.price_usd_oz < target_price
        and newest.price_usd_oz >= target_price) or
      (direction='BELOW' and previous.price_usd_oz > target_price
        and newest.price_usd_oz <= target_price)
    );
end;
$function$;

revoke all on function private.evaluate_cloud_gold_watches()
  from public,anon,authenticated;
