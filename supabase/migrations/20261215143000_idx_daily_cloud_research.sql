-- One shared *research* snapshot; no per-user portfolio data, trades or order information.
-- Supabase serves read-only results, while Vercel's scheduled server worker
-- requires a separate private publishing capability stored in Vault.
create table if not exists public.cloud_idx_daily_research_scan(
  id smallint primary key default 1 check(id=1),
  run_date date,
  status text not null default 'WAIT'
    check(status in('RUNNING','READY','WAIT','PARTIAL','UNAVAILABLE')),
  generated_at timestamptz,
  last_attempt_at timestamptz,
  source text not null default 'EODHD' check(source='EODHD'),
  report jsonb not null default '{}'::jsonb
);
insert into public.cloud_idx_daily_research_scan(id) values(1)
on conflict (id) do nothing;
alter table public.cloud_idx_daily_research_scan enable row level security;
revoke all on public.cloud_idx_daily_research_scan from public,anon,authenticated;
grant select on public.cloud_idx_daily_research_scan to authenticated;
drop policy if exists "IDX daily research read only to logged in accounts"
  on public.cloud_idx_daily_research_scan;
create policy "IDX daily research read only to logged in accounts"
  on public.cloud_idx_daily_research_scan for select to authenticated
  using (true);

-- A 64-character token generated and stored in Vault at deployment time.
-- Never paste API tokens or credential contents into migrations or GitHub.
create or replace function private.idx_daily_publish_token_valid(p_secret text)
returns boolean language plpgsql security definer set search_path=''
as $function$
declare expected_secret text;
begin
  if p_secret is null or pg_catalog.length(p_secret)<>64 or
      p_secret !~ '^[0-9a-f]{64}$' then return false; end if;
  select decrypted_secret into expected_secret from vault.decrypted_secrets
    where name='market_idx_cloud_publish_key' limit 1;
  return expected_secret is not null and expected_secret=p_secret;
end;
$function$;
revoke all on function private.idx_daily_publish_token_valid(text)
  from public,anon,authenticated;

-- Claim at most one scan per UTC day, with an optional safe retry only after
-- three hours if the initial worker crashed and left the run status RUNNING.
create or replace function public.claim_idx_daily_research_scan(
  p_secret text,p_day date)
returns boolean language plpgsql security definer set search_path=''
as $function$
declare affected integer;
begin
  if not private.idx_daily_publish_token_valid(p_secret) then return false; end if;
  if p_day <> (now() at time zone 'UTC')::date then return false; end if;
  update public.cloud_idx_daily_research_scan set
    run_date=p_day,status='RUNNING',last_attempt_at=now(),
    generated_at=null,report='{}'::jsonb
  where id=1 and (
    run_date is distinct from p_day or
    (status='RUNNING' and last_attempt_at<now()-interval '3 hours')
  );
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;

create or replace function public.publish_idx_daily_research_scan(
  p_secret text,p_payload jsonb)
returns boolean language plpgsql security definer set search_path=''
as $function$
declare
  r jsonb;
  k text;
  accepted boolean := false;
  affected integer;
begin
  if not private.idx_daily_publish_token_valid(p_secret) then return false; end if;
  if p_payload is null or
    pg_catalog.octet_length(p_payload::text)>16000 or
    p_payload->>'version'<>'IDX_DAILY_CLOUD_V1' or
    p_payload->>'source'<>'EODHD' or
    p_payload->>'status' not in ('READY','WAIT','PARTIAL','UNAVAILABLE') or
    pg_catalog.jsonb_typeof(p_payload->'topCandidates')<>'array' or
    pg_catalog.jsonb_array_length(p_payload->'topCandidates')>3 then return false; end if;
  if (p_payload->>'generatedAt')::timestamptz<now()-interval '2 hours'
    or (p_payload->>'generatedAt')::timestamptz>now()+interval '30 seconds'
  then return false; end if;
  if p_payload->>'status'<>'READY' and
     pg_catalog.jsonb_array_length(p_payload->'topCandidates')<>0
  then return false; end if;
  for r in select value from pg_catalog.jsonb_array_elements(p_payload->'topCandidates')
  loop
    if r->>'symbol' !~ '^[A-Z0-9]{2,7}$' or
      (r->>'close')::numeric<=50 or
      (r->>'stopLoss')::numeric>=(r->>'entry')::numeric or
      (r->>'entry')::numeric>=(r->>'takeProfit1')::numeric
    then return false; end if;
  end loop;
  update public.cloud_idx_daily_research_scan
    set status=p_payload->>'status',generated_at=now(),report=p_payload
    where id=1 and run_date=(now() at time zone 'UTC')::date
      and status='RUNNING' and last_attempt_at>now()-interval '2 hours';
  get diagnostics affected=row_count;
  accepted:=affected=1;
  return accepted;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow then
  return false;
end;
$function$;
revoke all on function public.claim_idx_daily_research_scan(text,date)
  from public,anon,authenticated;
revoke all on function public.publish_idx_daily_research_scan(text,jsonb)
  from public,anon,authenticated;
grant execute on function public.claim_idx_daily_research_scan(text,date) to anon;
grant execute on function public.publish_idx_daily_research_scan(text,jsonb) to anon;
