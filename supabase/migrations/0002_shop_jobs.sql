-- Scheduled jobs (pg_cron) for the shop. Times are UTC; Sri Lanka is UTC+5:30.

/**
 * Bank transfers: a WhatsApp reminder once the order has waited
 * settings.bank_reminder_hours, and after settings.bank_cancel_days the order
 * is cancelled and its sizes go back on sale.
 */
create function bank_transfer_followup() returns table (reminded int, cancelled int)
language plpgsql security definer set search_path = public as $$
declare s settings; r int; c int; rec record;
begin
  select * into s from settings;
  insert into messages (order_id, template, to_phone, body)
  select o.id, 'bank_reminder', o.phone,
         'Hi ' || split_part(o.name, ' ', 1) || ', order ' || o.order_no || ' is waiting for your bank transfer. Send the slip: ' || s.site || '/track/' || o.order_no
    from orders o
   where o.method = 'bank' and o.payment = 'pending' and o.status in ('placed', 'confirmed')
     and o.placed_at < now() - make_interval(hours => s.bank_reminder_hours)
     and not exists (select 1 from messages m where m.order_id = o.id and m.template = 'bank_reminder');
  get diagnostics r = row_count;

  c := 0;
  for rec in select id from orders
            where method = 'bank' and payment = 'pending' and status in ('placed', 'confirmed')
              and placed_at < now() - make_interval(days => s.bank_cancel_days)
            order by placed_at
  loop
    perform 1 from variants where id in (select variant_id from order_lines where order_id = rec.id) order by id for update;
    update variants v set reserved = greatest(0, v.reserved - l.qty) from order_lines l where l.order_id = rec.id and v.id = l.variant_id;
    update orders set status = 'cancelled' where id = rec.id;
    perform log_event(rec.id, 'cancelled', 'System', 'No bank transfer within ' || s.bank_cancel_days || ' days');
    c := c + 1;
  end loop;
  return query select r, c;
end $$;

select cron.schedule('bank-transfer-followup', '0 4 * * *', $$ select bank_transfer_followup() $$);   -- 9:30 am Colombo
