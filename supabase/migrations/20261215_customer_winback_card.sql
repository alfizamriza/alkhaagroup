-- Migration 20261215: dashboard card "Pelanggan belum balik" (Super Admin and kasir barber).
-- Run once in the Supabase SQL editor after 20261214. Synced into supabase/schema.sql.
--
-- No new table, no RLS change. Kasir RLS only shows today's barber_transactions, so the card reads
-- v_customer_stats through this role-checked security definer function (admin_kost is refused).
-- One query with LIMIT: no N+1.
--   tab '3_minggu': crm_card_min_days (21) <= days < crm_winback_days (30)
--   tab '1_bulan' : days >= crm_winback_days (30)
-- Only customers with at least one visit, marketing consent and no opt-out. Customers reminded less
-- than 14 days ago stay in the list (the app shows them disabled, "Diingatkan X hari lalu").

begin;

insert into public.app_settings (key, value) values ('crm_card_min_days', '21'::jsonb)
on conflict (key) do nothing;

create or replace function public.customer_winback_card(p_tab text, p_limit int default 5)
returns table (
  id                     uuid,
  name                   text,
  days_since_last_visit  int,
  last_service           text,
  last_reminder_at       timestamptz,
  total_count            bigint,
  min_days               int,
  max_days               int
)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_month int := public.crm_setting('crm_winback_days', 30);
  v_min   int := least(public.crm_setting('crm_card_min_days', 21), v_month - 1);
  v_lo    int;
  v_hi    int;  -- inclusive; null = no upper bound
begin
  if public.app_role() is null or public.app_role() not in ('super_admin', 'kasir_barber') then
    raise exception 'Tidak diizinkan' using errcode = '42501';
  end if;
  if p_tab = '3_minggu' then
    v_lo := v_min;
    v_hi := v_month - 1;
  elsif p_tab = '1_bulan' then
    v_lo := v_month;
    v_hi := null;
  else
    raise exception 'Tab tidak dikenal' using errcode = '22023';
  end if;

  return query
  select c.id, c.name, s.days_since_last_visit, lt.services,
         (select max(r.sent_at) from customer_reminders r where r.customer_id = c.id),
         count(*) over (),
         v_lo, v_hi
  from customers c
  join v_customer_stats s on s.customer_id = c.id
  left join lateral (
    select string_agg(ti.service_name, ', ' order by ti.service_name) as services
    from barber_transactions t
    join transaction_items ti on ti.transaction_id = t.id
    where t.id = (select t2.id from barber_transactions t2 where t2.customer_id = c.id order by t2.trx_at desc limit 1)
  ) lt on true
  where c.marketing_consent
    and c.opt_out_at is null
    and s.visit_count >= 1
    and s.days_since_last_visit >= v_lo
    and (v_hi is null or s.days_since_last_visit <= v_hi)
  order by s.days_since_last_visit desc, c.name
  limit least(greatest(p_limit, 1), 50);
end;
$$;

revoke execute on function public.customer_winback_card(text, int) from public, anon;
grant execute on function public.customer_winback_card(text, int) to authenticated;

notify pgrst, 'reload schema';

commit;
