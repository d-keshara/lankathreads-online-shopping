-- Catalogue & orders engine (Lanka Threads): schema for a real client shop on
-- Supabase. Mirrors packages/engine-catalogue (stock, pricing, order flow,
-- exchanges). A shop client gets its own Supabase project, so these
-- migrations stand alone.
--
-- Money is integer cents. Times are timestamptz, shown in settings.time_zone.
-- Shoppers never write tables directly: checkout, tracking and exchanges go
-- through security-definer functions that check stock under row locks and
-- work out prices in the database, so a tampered browser can't change a total.


-- ---------------------------------------------------------------- settings
create table settings (
  id boolean primary key default true check (id),            -- single row
  name text not null,
  site text not null,
  address text,
  time_zone text not null default 'Asia/Colombo',
  colombo_districts text[] not null default '{Colombo,Gampaha}',
  colombo_fee int not null default 35000 check (colombo_fee >= 0),
  other_fee int not null default 45000 check (other_fee >= 0),
  free_over int not null default 1200000 check (free_over >= 0),
  cod_limit int not null default 2000000 check (cod_limit >= 0),
  low_stock_at int not null default 2 check (low_stock_at >= 0),
  exchange_days int not null default 7 check (exchange_days between 1 and 30),
  bank_reminder_hours int not null default 24,
  bank_cancel_days int not null default 3,
  couriers text[] not null default '{}'
);

-- ---------------------------------------------------------------- people
create type shop_role as enum ('owner', 'packer');

create table profiles (
  user_id uuid primary key references auth.users on delete cascade,
  role shop_role not null,
  full_name text not null
);

create function my_role() returns shop_role language sql stable security definer set search_path = public as
  $$ select role from profiles where user_id = auth.uid() $$;
create function is_staff() returns boolean language sql stable as $$ select my_role() is not null $$;
create function is_owner() returns boolean language sql stable as $$ select my_role() = 'owner' $$;

-- ---------------------------------------------------------------- catalogue
create table categories (
  id text primary key,
  name text not null,
  grp text not null check (grp in ('women', 'men', 'batik')),
  sort int not null default 0
);

create table products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  category_id text not null references categories,
  description text not null default '',
  fabric text not null default '',
  care text not null default '',
  price int not null check (price > 0),
  sale_price int check (sale_price > 0 and sale_price < price),
  images text[] not null default '{}',
  tags text[] not null default '{}',
  added_on date not null default current_date,
  active boolean not null default true
);

create table variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products on delete cascade,
  size text not null,
  colour text not null,
  sku text not null unique,
  stock int not null default 0 check (stock >= 0),            -- on the shelf, including held items
  reserved int not null default 0 check (reserved >= 0),      -- held for orders not yet shipped
  check (reserved <= stock),
  unique (product_id, colour, size)
);
create index on variants (product_id);

create table promos (
  code text primary key check (code = upper(code)),
  percent int not null check (percent between 1 and 90),
  min_subtotal int not null default 0,
  active boolean not null default true,
  until date
);

-- ---------------------------------------------------------------- orders
create type pay_method as enum ('cod', 'card', 'lankaqr', 'bank');
create type order_status as enum ('placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled');
create type payment_status as enum ('pending', 'paid', 'failed', 'refunded');

create sequence order_seq start 1001;

create table orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique default 'LT-' || nextval('order_seq'),
  placed_at timestamptz not null default now(),
  name text not null,
  phone text not null check (phone ~ '^07[0-9] [0-9]{3} [0-9]{4}$'),
  email text,
  address text not null,
  city text not null,
  district text not null,
  note text,
  subtotal int not null,
  discount int not null default 0,
  promo_code text references promos,
  delivery int not null,
  total int not null,
  check (total = subtotal - discount + delivery),
  method pay_method not null,
  payment payment_status not null default 'pending',
  paid_at timestamptz,
  payment_ref text unique,                                     -- gateway id or slip: never paid twice
  cod_settled_at timestamptz,
  status order_status not null default 'placed',
  courier text,
  tracking_no text,
  check (status not in ('shipped', 'delivered') or (courier is not null and tracking_no is not null))
);
create index on orders (placed_at desc);
create index on orders (status);

create table order_lines (
  order_id uuid not null references orders on delete cascade,
  variant_id uuid not null references variants,
  product_id uuid not null references products,
  name text not null,                                          -- copied: later edits don't change old orders
  size text not null,
  colour text not null,
  qty int not null check (qty > 0),
  unit_price int not null check (unit_price > 0),
  list_price int not null,
  primary key (order_id, variant_id)
);

create table order_events (                                    -- the timeline the customer sees
  id bigint generated always as identity primary key,
  order_id uuid not null references orders on delete cascade,
  status text not null,
  at timestamptz not null default now(),
  by_name text not null,
  note text
);
create index on order_events (order_id, at);

create table returns (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders,
  requested_at timestamptz not null default now(),
  type text not null check (type in ('exchange', 'refund')),
  reason text not null,
  status text not null default 'requested' check (status in ('requested', 'approved', 'received', 'closed', 'rejected')),
  refund int,
  check (type = 'exchange' or reason = 'faulty')
);
create table return_lines (
  return_id uuid not null references returns on delete cascade,
  variant_id uuid not null references variants,
  qty int not null check (qty > 0),
  swap_to uuid references variants,
  primary key (return_id, variant_id)
);

create table stock_moves (
  id bigint generated always as identity primary key,
  variant_id uuid not null references variants,
  qty int not null,
  reason text not null check (reason in ('sale', 'cancel', 'restock', 'adjust', 'return', 'exchange')),
  at timestamptz not null default now(),
  by_name text not null,
  ref text
);

create table messages (
  id bigint generated always as identity primary key,
  order_id uuid references orders,
  template text not null,
  to_phone text not null,
  body text not null,
  at timestamptz not null default now(),
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed'))
);

create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid default auth.uid(),
  action text not null,
  detail text
);

-- ---------------------------------------------------------------- helpers
create function local_today() returns date language sql stable as
  $$ select (now() at time zone (select time_zone from settings))::date $$;

/** 07X XXX XXXX from any common way of writing a Sri Lankan mobile; null if it isn't one. */
create function normal_phone(raw text) returns text language plpgsql immutable as $$
declare d text := regexp_replace(raw, '[^0-9+]', '', 'g');
begin
  if d like '+94%' then d := '0' || substr(d, 4);
  elsif d like '94%' and length(d) = 11 then d := '0' || substr(d, 3);
  end if;
  if d !~ '^07[0-9]{8}$' then return null; end if;
  return substr(d, 1, 3) || ' ' || substr(d, 4, 3) || ' ' || substr(d, 7);
end $$;

create function unit_price(p products) returns int language sql immutable as
  $$ select case when p.sale_price is not null and p.sale_price < p.price then p.sale_price else p.price end $$;

create function zone_fee(p_district text) returns int language sql stable as $$
  select case when exists (select 1 from unnest(s.colombo_districts) d where lower(d) = lower(trim(p_district)))
    then s.colombo_fee else s.other_fee end
  from settings s
$$;

create function log_event(p_order uuid, p_status text, p_by text, p_note text default null) returns void language sql as
  $$ insert into order_events (order_id, status, by_name, note) values (p_order, p_status, p_by, p_note) $$;

create function actor_name() returns text language sql stable security definer set search_path = public as
  $$ select coalesce((select full_name || ' (' || role || ')' from profiles where user_id = auth.uid()), 'System') $$;

-- ---------------------------------------------------------------- pricing
/**
 * The same calculation as the engine's quote(): sale price, then the promo
 * (full-price items only, whole rupees), then delivery by district, free once
 * goods after discount reach settings.free_over. cart = [{variant_id, qty}].
 */
create function quote(p_cart jsonb, p_district text, p_promo text default null)
returns table (subtotal int, sale_saving int, discount int, delivery int, total int, promo_ok boolean, promo_reason text)
language plpgsql stable as $$
declare
  s settings;
  v_sub int := 0; v_save int := 0; v_full int := 0; v_disc int := 0; v_del int; pr promos;
  ok boolean := null; why text := null;
begin
  select * into s from settings;
  select coalesce(sum(unit_price(p) * c.qty), 0), coalesce(sum((p.price - unit_price(p)) * c.qty), 0),
         coalesce(sum(case when unit_price(p) = p.price then p.price * c.qty else 0 end), 0)
    into v_sub, v_save, v_full
    from (select (x->>'variant_id')::uuid as vid, sum((x->>'qty')::int) as qty from jsonb_array_elements(p_cart) x group by 1) c
    join variants v on v.id = c.vid join products p on p.id = v.product_id and p.active
   where c.qty > 0;
  if coalesce(trim(p_promo), '') <> '' then
    select * into pr from promos where code = upper(trim(p_promo));
    if not found or not pr.active or (pr.until is not null and pr.until < local_today()) then ok := false; why := 'This code is not valid';
    elsif v_sub < pr.min_subtotal then ok := false; why := 'For orders over ' || (pr.min_subtotal / 100) || ' rupees';
    elsif v_full = 0 then ok := false; why := 'Sale items are already reduced';
    else ok := true; v_disc := round(v_full * pr.percent / 100.0 / 100) * 100;
    end if;
  end if;
  if v_sub = 0 or v_sub - v_disc >= s.free_over then v_del := 0; else v_del := zone_fee(p_district); end if;
  return query select v_sub, v_save, v_disc, v_del, v_sub - v_disc + v_del, ok, why;
end $$;

-- ---------------------------------------------------------------- checkout
/**
 * Places an order for anyone (the shop is public). Locks the variant rows in a
 * fixed order so two shoppers racing for the last size can't both get it,
 * prices everything here, holds the stock and queues the WhatsApp message.
 * Returns {ok, order_no, id, total} or {ok:false, errors[]}.
 */
create function place_order(p_cart jsonb, p_customer jsonb, p_method pay_method, p_promo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s settings; q record; v_phone text; errs text[] := '{}'; v_order orders; short int;
  v_name text := trim(p_customer->>'name'); v_district text := trim(coalesce(p_customer->>'district', ''));
begin
  select * into s from settings;
  v_phone := normal_phone(coalesce(p_customer->>'phone', ''));
  if coalesce(v_name, '') = '' then errs := array_append(errs, 'Enter your name'); end if;
  if v_phone is null then errs := array_append(errs, 'Enter a mobile number like 077 123 4567'); end if;
  if coalesce(trim(p_customer->>'address'), '') = '' or coalesce(trim(p_customer->>'city'), '') = '' then errs := array_append(errs, 'Enter the delivery address and town'); end if;
  if v_district = '' then errs := array_append(errs, 'Pick your district'); end if;

  -- lock the sizes being bought, always in id order (no deadlocks)
  perform 1 from variants where id in (select (x->>'variant_id')::uuid from jsonb_array_elements(p_cart) x) order by id for update;

  select * into q from quote(p_cart, v_district, p_promo);
  if q.subtotal = 0 then errs := array_append(errs, 'Your bag is empty'); end if;
  if q.promo_ok = false then errs := array_append(errs, q.promo_reason); end if;
  if p_method = 'cod' and q.total > s.cod_limit then errs := array_append(errs, ('Cash on delivery is for orders up to ' || (s.cod_limit / 100) || ' rupees')); end if;
  select count(*) into short
    from (select (x->>'variant_id')::uuid as vid, sum((x->>'qty')::int) as qty from jsonb_array_elements(p_cart) x group by 1) c
    left join variants v on v.id = c.vid
   where v.id is null or c.qty > v.stock - v.reserved;
  if short > 0 then errs := array_append(errs, 'Some sizes sold out while you were shopping'); end if;
  if array_length(errs, 1) > 0 then return jsonb_build_object('ok', false, 'errors', to_jsonb(errs)); end if;

  insert into orders (name, phone, email, address, city, district, note, subtotal, discount, promo_code, delivery, total, method)
  values (v_name, v_phone, nullif(trim(p_customer->>'email'), ''), trim(p_customer->>'address'), trim(p_customer->>'city'), v_district,
          nullif(trim(p_customer->>'note'), ''), q.subtotal, q.discount, case when q.promo_ok then upper(trim(p_promo)) end, q.delivery, q.total, p_method)
  returning * into v_order;
  insert into order_lines (order_id, variant_id, product_id, name, size, colour, qty, unit_price, list_price)
  select v_order.id, v.id, p.id, p.name, v.size, v.colour, c.qty, unit_price(p), p.price
    from (select (x->>'variant_id')::uuid as vid, sum((x->>'qty')::int) as qty from jsonb_array_elements(p_cart) x group by 1) c
    join variants v on v.id = c.vid join products p on p.id = v.product_id;
  update variants v set reserved = v.reserved + c.qty
    from (select (x->>'variant_id')::uuid as vid, sum((x->>'qty')::int) as qty from jsonb_array_elements(p_cart) x group by 1) c
   where v.id = c.vid;
  perform log_event(v_order.id, 'placed', 'Customer');
  insert into messages (order_id, template, to_phone, body) values (v_order.id, 'order_placed', v_phone,
    s.name || ': thank you ' || split_part(v_name, ' ', 1) || '! Order ' || v_order.order_no || ' is in. Track it: ' || s.site || '/track/' || v_order.order_no);
  return jsonb_build_object('ok', true, 'order_no', v_order.order_no, 'id', v_order.id, 'total', v_order.total);
end $$;

-- ---------------------------------------------------------------- payments
/** Card / LankaQR: called only by the payment webhook (service role), never the browser. */
create function mark_paid(p_order uuid, p_ref text, p_by text default 'Payment gateway') returns void language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Order not found'; end if;
  if o.status = 'cancelled' then raise exception 'This order was cancelled'; end if;
  if o.method = 'cod' then raise exception 'Cash on delivery is paid to the courier'; end if;
  if o.payment = 'paid' then return; end if;
  if auth.uid() is not null and not is_staff() then raise exception 'Not allowed'; end if;
  update orders set payment = 'paid', paid_at = now(), payment_ref = p_ref where id = p_order;
  perform log_event(p_order, 'paid', p_by);
end $$;

/** Owner checked a bank slip. */
create function confirm_bank_payment(p_order uuid, p_ref text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  if (select method from orders where id = p_order) <> 'bank' then raise exception 'Not a bank transfer order'; end if;
  perform mark_paid(p_order, p_ref, actor_name());
end $$;

/** Couriers pay over the COD cash they collected. */
create function settle_cod(p_orders uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare ids uuid[];
begin
  if not is_owner() then raise exception 'Only the owner records courier payouts'; end if;
  with done as (
    update orders set cod_settled_at = now()
     where id = any(p_orders) and method = 'cod' and status = 'delivered' and cod_settled_at is null
    returning id)
  select array_agg(id) into ids from done;
  insert into order_events (order_id, status, by_name) select unnest(ids), 'cod_settled', actor_name();
  return coalesce(array_length(ids, 1), 0);
end $$;

-- ---------------------------------------------------------------- order flow
/** placed > confirmed > packed > shipped > delivered; cancel before it ships. Stock moves with the order. */
create function advance_order(p_order uuid, p_to order_status, p_courier text default null, p_tracking text default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare o orders; allowed boolean; who text := actor_name();
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Order not found'; end if;
  allowed := (o.status = 'placed' and p_to in ('confirmed', 'cancelled'))
          or (o.status = 'confirmed' and p_to in ('packed', 'cancelled'))
          or (o.status = 'packed' and p_to in ('shipped', 'cancelled'))
          or (o.status = 'shipped' and p_to = 'delivered');
  if not allowed then raise exception 'A % order can''t be marked %', o.status, p_to; end if;
  if p_to = 'packed' and o.method <> 'cod' and o.payment <> 'paid' then raise exception 'Wait for the payment before packing'; end if;
  if p_to = 'shipped' and (coalesce(trim(p_courier), '') = '' or coalesce(trim(p_tracking), '') = '') then
    raise exception 'Add the courier and tracking number';
  end if;

  perform 1 from variants where id in (select variant_id from order_lines where order_id = p_order) order by id for update;
  if p_to = 'cancelled' then
    update variants v set reserved = greatest(0, v.reserved - l.qty) from order_lines l where l.order_id = p_order and v.id = l.variant_id;
    update orders set status = 'cancelled', payment = case when payment = 'paid' then 'refunded'::payment_status else payment end where id = p_order;
  elsif p_to = 'shipped' then
    update variants v set stock = greatest(0, v.stock - l.qty), reserved = greatest(0, v.reserved - l.qty)
      from order_lines l where l.order_id = p_order and v.id = l.variant_id;
    insert into stock_moves (variant_id, qty, reason, by_name, ref) select variant_id, -qty, 'sale', who, o.order_no from order_lines where order_id = p_order;
    update orders set status = 'shipped', courier = trim(p_courier), tracking_no = trim(p_tracking) where id = p_order;
  elsif p_to = 'delivered' and o.method = 'cod' then
    update orders set status = 'delivered', payment = 'paid', paid_at = now() where id = p_order;
  else
    update orders set status = p_to where id = p_order;
  end if;
  perform log_event(p_order, p_to::text, who, p_note);
end $$;

/** Tracking page: order number + the phone it was placed with, nothing else. */
create function track_order(p_order_no text, p_phone text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order_no', o.order_no, 'placed_at', o.placed_at, 'status', o.status, 'method', o.method, 'payment', o.payment,
    'total', o.total, 'delivery', o.delivery, 'courier', o.courier, 'tracking_no', o.tracking_no,
    'lines', (select jsonb_agg(jsonb_build_object('name', name, 'size', size, 'colour', colour, 'qty', qty, 'price', unit_price)) from order_lines where order_id = o.id),
    'timeline', (select jsonb_agg(jsonb_build_object('status', status, 'at', at) order by at) from order_events where order_id = o.id))
  from orders o
  where upper(o.order_no) = upper(trim(p_order_no)) and o.phone = normal_phone(p_phone)
$$;

-- ---------------------------------------------------------------- exchanges
create function request_exchange(p_order_no text, p_phone text, p_variant uuid, p_swap_to uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare o orders; delivered date; bought int; already int; r uuid; s settings; f variants; t variants;
begin
  select * into s from settings;
  select * into o from orders where upper(order_no) = upper(trim(p_order_no)) and phone = normal_phone(p_phone);
  if not found then raise exception 'Order not found'; end if;
  select (max(at) at time zone s.time_zone)::date into delivered from order_events where order_id = o.id and status = 'delivered';
  if o.status <> 'delivered' or delivered is null then raise exception 'Exchanges open once the order is delivered'; end if;
  if local_today() - delivered > s.exchange_days then raise exception 'Exchanges are within % days of delivery', s.exchange_days; end if;
  select qty into bought from order_lines where order_id = o.id and variant_id = p_variant;
  if bought is null then raise exception 'That item is not in this order'; end if;
  select coalesce(sum(rl.qty), 0) into already from return_lines rl join returns rt on rt.id = rl.return_id
   where rt.order_id = o.id and rt.status <> 'rejected' and rl.variant_id = p_variant;
  if already >= bought then raise exception 'This item was already sent back'; end if;
  select * into f from variants where id = p_variant;
  select * into t from variants where id = p_swap_to;
  if t.id is null or t.product_id <> f.product_id or t.id = f.id then raise exception 'Exchange for another size or colour of the same item'; end if;
  if t.stock - t.reserved < 1 then raise exception '% % is sold out', t.size, t.colour; end if;
  insert into returns (order_id, type, reason) values (o.id, 'exchange', p_reason) returning id into r;
  insert into return_lines (return_id, variant_id, qty, swap_to) values (r, p_variant, 1, p_swap_to);
  perform log_event(o.id, 'return_requested', 'Customer', p_reason);
  return r;
end $$;

create function decide_return(p_return uuid, p_approve boolean) returns void language plpgsql security definer set search_path = public as $$
declare rt returns;
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  select * into rt from returns where id = p_return for update;
  if rt.status <> 'requested' then raise exception 'Already handled'; end if;
  if p_approve then
    perform 1 from variants where id in (select swap_to from return_lines where return_id = p_return) order by id for update;
    if exists (select 1 from return_lines l join variants v on v.id = l.swap_to where l.return_id = p_return and v.stock - v.reserved < l.qty) then
      raise exception 'The replacement size has sold out';
    end if;
    update variants v set reserved = v.reserved + l.qty from return_lines l where l.return_id = p_return and v.id = l.swap_to;
    update returns set status = 'approved' where id = p_return;
  else
    update returns set status = 'rejected' where id = p_return;
  end if;
end $$;

/** The parcel came back: good items go back on the shelf, the new size goes out. */
create function receive_return(p_return uuid) returns void language plpgsql security definer set search_path = public as $$
declare rt returns; who text := actor_name(); no text;
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  select * into rt from returns where id = p_return for update;
  if rt.status <> 'approved' then raise exception 'Approve the return first'; end if;
  select order_no into no from orders where id = rt.order_id;
  if rt.reason <> 'faulty' then
    update variants v set stock = v.stock + l.qty from return_lines l where l.return_id = p_return and v.id = l.variant_id;
    insert into stock_moves (variant_id, qty, reason, by_name, ref) select variant_id, qty, 'return', who, no from return_lines where return_id = p_return;
  end if;
  update variants v set stock = v.stock - l.qty, reserved = v.reserved - l.qty from return_lines l where l.return_id = p_return and v.id = l.swap_to;
  insert into stock_moves (variant_id, qty, reason, by_name, ref) select swap_to, -qty, 'exchange', who, no from return_lines where return_id = p_return and swap_to is not null;
  update returns set status = 'closed' where id = p_return;
  perform log_event(rt.order_id, 'return_closed', who);
end $$;

-- ---------------------------------------------------------------- stock
create function restock(p_variant uuid, p_qty int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  if p_qty <= 0 then raise exception 'Enter how many arrived'; end if;
  update variants set stock = stock + p_qty where id = p_variant;
  insert into stock_moves (variant_id, qty, reason, by_name, ref) values (p_variant, p_qty, 'restock', actor_name(), 'restock');
end $$;

create function count_stock(p_variant uuid, p_count int) returns void language plpgsql security definer set search_path = public as $$
declare v variants;
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  select * into v from variants where id = p_variant for update;
  if p_count < v.reserved then raise exception '% are held for open orders', v.reserved; end if;
  update variants set stock = p_count where id = p_variant;
  if p_count <> v.stock then
    insert into stock_moves (variant_id, qty, reason, by_name, ref) values (p_variant, p_count - v.stock, 'adjust', actor_name(), 'count');
  end if;
end $$;

-- ---------------------------------------------------------------- reports
create view sales_by_day with (security_invoker = true) as
  select (placed_at at time zone (select time_zone from settings))::date as day, count(*) as orders, sum(total) as sales
    from orders where status <> 'cancelled' and payment not in ('refunded', 'failed')
   group by 1;

create view low_stock with (security_invoker = true) as
  select v.*, p.name as product_name, v.stock - v.reserved as available
    from variants v join products p on p.id = v.product_id
   where v.stock - v.reserved <= (select low_stock_at from settings);

-- ---------------------------------------------------------------- row-level security
alter table settings enable row level security;
alter table profiles enable row level security;
alter table categories enable row level security;
alter table products enable row level security;
alter table variants enable row level security;
alter table promos enable row level security;
alter table orders enable row level security;
alter table order_lines enable row level security;
alter table order_events enable row level security;
alter table returns enable row level security;
alter table return_lines enable row level security;
alter table stock_moves enable row level security;
alter table messages enable row level security;
alter table audit_log enable row level security;

-- the shop window is public
create policy "public read" on settings for select using (true);
create policy "public read" on categories for select using (true);
create policy "public read" on products for select using (active or is_staff());
create policy "public read" on variants for select using (is_staff() or exists (select 1 from products p where p.id = product_id and p.active));
-- the owner runs the catalogue and the rules; the packer only moves stock (through restock/count_stock)
create policy "owner writes" on settings for update using (is_owner()) with check (is_owner());
create policy "owner writes" on categories for all using (is_owner()) with check (is_owner());
create policy "owner writes" on products for all using (is_owner()) with check (is_owner());
create policy "owner writes" on variants for all using (is_owner()) with check (is_owner());
create policy "owner" on promos for all using (is_owner()) with check (is_owner());
create policy "own profile" on profiles for select using (user_id = auth.uid() or is_owner());
create policy "owner manages" on profiles for all using (is_owner()) with check (is_owner());
-- orders: staff read; changes only through the functions above
create policy "staff read" on orders for select using (is_staff());
create policy "staff read" on order_lines for select using (is_staff());
create policy "staff read" on order_events for select using (is_staff());
create policy "staff read" on returns for select using (is_staff());
create policy "staff read" on return_lines for select using (is_staff());
create policy "staff read" on stock_moves for select using (is_staff());
create policy "staff read" on messages for select using (is_staff());
create policy "owner reads" on audit_log for select using (is_owner());

-- every settings change is logged
create function audit_settings() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (action, detail) values ('settings changed', to_jsonb(new)::text);
  return new;
end $$;
create trigger settings_audit after update on settings for each row execute function audit_settings();
