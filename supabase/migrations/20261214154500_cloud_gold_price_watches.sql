-- Personal phone-only XAU/USD reference-price crosses (not trading orders).
-- Each alert fires only when two SUCCESSIVE independent spot samples cross the
-- level; a single snapshot cannot prove an intrabar touch.
create table if not exists public.cloud_gold_price_watches(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  direction text not null check(direction in ('ABOVE','BELOW')),
  target_price numeric(15,2) not null check(target_price between 100 and 100000),
  status text not null default 'ACTIVE' check(status in ('ACTIVE','TRIGGERED','CANCELLED')),
  created_at timestamptz not null default now(),
  triggered_at timestamptz,
  triggered_price numeric(15,5),
  check(status <> 'TRIGGERED' or (triggered_at is not null and triggered_price is not null))
);
create index if not exists cloud_gold_price_watches_owner_idx
 on public.cloud_gold_price_watches(user_id,created_at desc);
create index if not exists cloud_gold_price_watches_active_idx
 on public.cloud_gold_price_watches(status) where status='ACTIVE';
alter table public.cloud_gold_price_watches enable row level security;
revoke all on public.cloud_gold_price_watches from anon,authenticated;
grant select,insert,delete on public.cloud_gold_price_watches to authenticated;
grant update(status) on public.cloud_gold_price_watches to authenticated;
drop policy if exists "Owner can read gold spot watches" on public.cloud_gold_price_watches;
create policy "Owner can read gold spot watches"
 on public.cloud_gold_price_watches for select to authenticated
 using ((select auth.uid())=user_id);
drop policy if exists "Owner can create active gold spot watches" on public.cloud_gold_price_watches;
create policy "Owner can create active gold spot watches"
 on public.cloud_gold_price_watches for insert to authenticated
 with check ((select auth.uid())=user_id and status='ACTIVE'
   and triggered_at is null and triggered_price is null);
drop policy if exists "Owner can cancel gold spot watches" on public.cloud_gold_price_watches;
create policy "Owner can cancel gold spot watches"
 on public.cloud_gold_price_watches for update to authenticated
 using ((select auth.uid())=user_id and status='ACTIVE')
 with check ((select auth.uid())=user_id and status='CANCELLED'
   and triggered_at is null and triggered_price is null);
drop policy if exists "Owner can delete gold spot watches" on public.cloud_gold_price_watches;
create policy "Owner can delete gold spot watches"
 on public.cloud_gold_price_watches for delete to authenticated
 using ((select auth.uid())=user_id);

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
     newest.observed_at < now()-interval '10 minutes' or
     previous.observed_at < now()-interval '22 minutes' or
     newest.observed_at - previous.observed_at > interval '12 minutes' then
    return;
  end if;
  update public.cloud_gold_price_watches
    set status='TRIGGERED',
        triggered_at=newest.observed_at,
        triggered_price=newest.price_usd_oz
    where status='ACTIVE' and (
      (direction='ABOVE' and previous.price_usd_oz < target_price
        and newest.price_usd_oz >= target_price) or
      (direction='BELOW' and previous.price_usd_oz > target_price
        and newest.price_usd_oz <= target_price)
    );
end;
$function$;
revoke all on function private.evaluate_cloud_gold_watches() from public,anon,authenticated;

-- 1 minute after the price sampling schedule (0,5,10,...).
select cron.schedule('market_gold_watches_5min','1-59/5 * * * *',
 'select private.evaluate_cloud_gold_watches();');
