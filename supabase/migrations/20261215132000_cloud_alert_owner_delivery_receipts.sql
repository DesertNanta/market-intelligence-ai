-- Read-only, owner-specific delivery receipts for Cloud Gold research and price watches.
-- Database triggers mirror delivery status, but never copy Telegram token/chat ID or message text.
-- This diagnostic channel is NOT a recommendation, order, or provider quote.
create table if not exists public.cloud_alert_delivery_receipts (
  source text not null check(source in ('GOLD_LEVEL','GOLD_MOMENTUM')),
  source_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  state text not null check(state in('PENDING','INFLIGHT','RETRY','SENT','FAILED')),
  queued_at timestamptz not null,
  sent_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key(source,source_id)
);
create index if not exists cloud_alert_delivery_receipts_owner_idx
  on public.cloud_alert_delivery_receipts(user_id,queued_at desc);
alter table public.cloud_alert_delivery_receipts enable row level security;
revoke all on public.cloud_alert_delivery_receipts from public,anon,authenticated;
grant select on public.cloud_alert_delivery_receipts to authenticated;
drop policy if exists "Owner reads only their cloud alert delivery receipts"
  on public.cloud_alert_delivery_receipts;
create policy "Owner reads only their cloud alert delivery receipts"
  on public.cloud_alert_delivery_receipts
  for select to authenticated
  using ((select auth.uid())=user_id);

create or replace function private.mirror_gold_alert_delivery_receipt()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare
  notice_source text;
  notice_id uuid;
begin
  if TG_TABLE_SCHEMA<>'private' then return new; end if;
  if TG_TABLE_NAME='cloud_telegram_alert_outbox' then
    notice_source:='GOLD_LEVEL';
    notice_id:=new.watch_id;
  elsif TG_TABLE_NAME='cloud_gold_momentum_alert_outbox' then
    notice_source:='GOLD_MOMENTUM';
    notice_id:=new.id;
  else
    return new;
  end if;
  insert into public.cloud_alert_delivery_receipts
    (source,source_id,user_id,state,queued_at,sent_at,updated_at)
  values(notice_source,notice_id,new.user_id,new.state,
    new.queued_at,new.sent_at,now())
  on conflict(source,source_id) do update set
    state=excluded.state,sent_at=excluded.sent_at,
    updated_at=excluded.updated_at
  where public.cloud_alert_delivery_receipts.user_id=excluded.user_id;
  return new;
end;
$function$;
revoke all on function private.mirror_gold_alert_delivery_receipt()
  from public,anon,authenticated;

drop trigger if exists mirror_gold_level_delivery_status on private.cloud_telegram_alert_outbox;
create trigger mirror_gold_level_delivery_status
  after insert or update of state,sent_at on private.cloud_telegram_alert_outbox
  for each row execute function private.mirror_gold_alert_delivery_receipt();

drop trigger if exists mirror_gold_momentum_delivery_status on private.cloud_gold_momentum_alert_outbox;
create trigger mirror_gold_momentum_delivery_status
  after insert or update of state,sent_at on private.cloud_gold_momentum_alert_outbox
  for each row execute function private.mirror_gold_alert_delivery_receipt();

-- Backfill only delivery metadata for already recorded alerts; no new Telegram messages.
insert into public.cloud_alert_delivery_receipts
  (source,source_id,user_id,state,queued_at,sent_at)
select 'GOLD_LEVEL',watch_id,user_id,state,queued_at,sent_at
  from private.cloud_telegram_alert_outbox
on conflict(source,source_id) do nothing;
insert into public.cloud_alert_delivery_receipts
  (source,source_id,user_id,state,queued_at,sent_at)
select 'GOLD_MOMENTUM',id,user_id,state,queued_at,sent_at
  from private.cloud_gold_momentum_alert_outbox
on conflict(source,source_id) do nothing;
