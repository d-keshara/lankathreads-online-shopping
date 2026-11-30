# Lanka Threads shop: Supabase database

Ready for a real client, not wired into the demo (the demo runs in the browser).
One Supabase project per shop, created under the client's own account.

## Set up

1. Database > Extensions: enable `pg_cron`.
2. SQL editor: run `migrations/0001_shop.sql`, then `migrations/0002_shop_jobs.sql`.
3. Insert the `settings` row (name, site, delivery fees, free-delivery amount, COD limit, couriers), the
   categories, products and their sizes (`variants`), and any promo codes.
4. Auth: create the logins, then a `profiles` row for each: `owner` or `packer`.
5. When importing old orders, move the order number on: `select setval('order_seq', <highest order number>);`

## What lives in the database

- Prices are worked out on the server: `quote(cart, district, promo)` follows the same rules as
  `packages/engine-catalogue` (sale price, promo on full-price items only, delivery by district, free over the
  threshold). The tests compare the two on 60 carts from today's catalogue.
- Shoppers never write tables. `place_order` locks the sizes being bought (always in the same order, so no
  deadlocks), checks stock, prices the order, holds the stock and queues the WhatsApp confirmation. Two shoppers
  racing for the last size: one gets it, the other gets "sold out while you were shopping".
- `advance_order` runs placed > confirmed > packed > shipped > delivered (or cancelled before shipping) with the
  same checks as the engine: online and bank orders are paid before packing, shipping needs a courier and a
  tracking number, cancelling releases stock and refunds a card payment.
- `mark_paid` is for the PayHere notify callback (service role), idempotent and with a unique gateway reference;
  `confirm_bank_payment` is for the owner after checking a slip; `settle_cod` records the courier's weekly payout.
- `track_order(order_no, phone)` is the only way the public sees an order: number and the same mobile.
- `request_exchange`, `decide_return`, `receive_return`: size exchanges inside the exchange window; the new size
  is held when approved, and the shelf and the swap move when the parcel comes back.
- `restock` and `count_stock` (a count can't go below what open orders hold) log every stock move.
- Row-level security: the public reads the active catalogue and the settings; staff read orders; only the owner
  edits products, prices, promo codes and settings (logged in `audit_log`); the packer moves stock and orders
  through the functions above.
- Job: every morning, unpaid bank transfers get a WhatsApp reminder after a day and are cancelled after three,
  with their sizes back on sale.

## Test

`npm test` runs the migrations in PGlite (in-process Postgres) with small stand-ins for
Supabase's `auth` and `cron` schemas. PGlite has one connection, so the "last size" test runs the two checkouts
one after the other; on Supabase the row locks in `place_order` give the same result when they really overlap.
