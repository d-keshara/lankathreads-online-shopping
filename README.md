# Lanka Threads — online clothing shop demo

A demo online shop for linen and cotton clothing and hand-dyed batik, with a full back office: orders, stock by
size and colour, customers, reports and WhatsApp updates, run from a laptop or a phone.
Built by D. Kezara (Oreveon Technologies). Lanka Threads is not a real business; names, numbers and address are samples.

## What's inside
- **Shop website** — New in, Women, Men, Batik and Sale, filter pills for type, size, colour and price, product
  pages with colour swatches, sizes that grey out when sold out, "Only 2 left", a size guide and delivery dates
  for the shopper's district, and a slide-in bag with a free-delivery bar.
- **Checkout** — one page, no account: contact, address with a district picker, cash on delivery, card or
  LankaQR (test-mode payment window) or bank transfer, promo codes, and a WhatsApp confirmation.
- **Tracking page** (`/track.html`) — order number + mobile: status steps, courier and tracking number, pay a held
  order, upload a bank slip, or ask for a size exchange within 7 days.
- **Shop system** (`/app/`) — sign in as a role, no password:
  - **Owner** — Today (live "New order received" alert with a chime, the work queue, sales, low stock, cash still
    with couriers), Orders with a full timeline and packing slip, Products & stock, Customers, colourful Reports,
    the WhatsApp outbox, and Settings (delivery fees, free delivery, COD limit, promo codes).
  - **Packer** — confirm, pack and ship orders, restock and count sizes; no money, reports or settings.
- **Live link** — an order placed on the shop shows up in an open shop system instantly (same browser).

Front end only: data is kept in the visitor's browser (localStorage) and resets daily. The shop rules live in a
small tested engine (`packages/engine-catalogue`: stock that is never oversold, one price calculation, the order
flow, exchanges, reports), and `supabase/` holds a ready database for a real shop: schema, row-level security,
checkout and order rules as SQL functions with row locks, and a daily job for unpaid bank transfers.

## Run
```bash
npm install
npm run dev      # http://localhost:5180
npm run build    # output in dist/
npm test         # engine, store and database tests
```

## Stack
Vite · TypeScript · React (shop system) · Vitest · Supabase (Postgres) · Playwright (e2e)

Photos: Pexels (cropped), see `design/credits.json` in the working copy.
