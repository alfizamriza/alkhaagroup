-- Migration 20261216: mask the customer's phone number of bookings in activity_logs.
-- Run once in the Supabase SQL editor after 20261214 (needs public.mask_phone). Synced into supabase/schema.sql.
--
-- Part 1: new booking changes are logged with customer_phone masked (0812****031); log_changes() itself is
--         unchanged for the other tables. The bookings table keeps the full number (needed for WhatsApp).
-- Part 2: masks the numbers already stored in old log rows. IRREVERSIBLE for the log: the full number
--         stays only in public.bookings. Skip part 2 if the old log must stay as it is.

begin;

-- ---------- Part 1: trigger for new changes ----------
create or replace function public.log_booking_changes()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_old := to_jsonb(old) || jsonb_build_object('customer_phone', public.mask_phone(old.customer_phone));
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_new := to_jsonb(new) || jsonb_build_object('customer_phone', public.mask_phone(new.customer_phone));
  end if;
  insert into activity_logs (user_id, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), tg_op, tg_table_name, coalesce(v_new ->> 'id', v_old ->> 'id'), v_old, v_new);
  return null;
end;
$$;

drop trigger if exists trg_log_bookings on public.bookings;
create trigger trg_log_bookings after insert or update or delete on public.bookings
  for each row execute function public.log_booking_changes();

-- ---------- Part 2: mask numbers already in the log (irreversible) ----------
update public.activity_logs
set old_data = case
      when old_data ? 'customer_phone' and jsonb_typeof(old_data -> 'customer_phone') = 'string'
           and position('*' in old_data ->> 'customer_phone') = 0
      then old_data || jsonb_build_object('customer_phone', public.mask_phone(old_data ->> 'customer_phone'))
      else old_data end,
    new_data = case
      when new_data ? 'customer_phone' and jsonb_typeof(new_data -> 'customer_phone') = 'string'
           and position('*' in new_data ->> 'customer_phone') = 0
      then new_data || jsonb_build_object('customer_phone', public.mask_phone(new_data ->> 'customer_phone'))
      else new_data end
where table_name = 'bookings'
  and (old_data ? 'customer_phone' or new_data ? 'customer_phone');

commit;
