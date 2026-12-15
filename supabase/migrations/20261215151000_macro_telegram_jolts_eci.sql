-- Expand ONLY the verified BLS event reminder kinds.
-- Existing Telegram Cron, delivery receipts, RLS, rates, and source checks
-- remain unchanged. No changes to subscriptions or broker orders.
alter table public.cloud_us_macro_reminders
  drop constraint if exists cloud_us_macro_reminders_kind_check;
alter table public.cloud_us_macro_reminders
  add constraint cloud_us_macro_reminders_kind_check
  check(kind in ('CPI','PPI','NFP','PCE','GDP','RETAIL_SALES',
    'JOLTS','ECI'));
