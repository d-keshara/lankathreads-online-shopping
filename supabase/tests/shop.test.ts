// Runs the real shop migrations against an in-process Postgres (PGlite) with
// small stand-ins for Supabase's auth and cron schemas, loads today's Lanka
// Threads catalogue, and checks that the SQL gives the same prices as the
// TypeScript engine, never oversells the last size, follows the order flow,
// and that row-level security keeps orders private.
import { PGlite } from '@electric-sql/pglite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { colomboNow } from '@demo/engine-membership';
import { available, quote as engineQuote, type CartLine } from '@demo/engine-catalogue';
import { buildSeed } from '../../src/data/seed.ts';

const sql = (f: string) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8');
const db = new PGlite();
const doc = buildSeed();
const today = colomboNow().date;

/** Demo ids -> stable uuids. */
const u = (id: string) => {
  const h = createHash('md5').update(id).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};
const users = { owner: '00000000-0000-0000-0000-0000000000b1', packer: '00000000-0000-0000-0000-0000000000b2', stranger: '00000000-0000-0000-0000-0000000000b3' };

type Rows<T> = { rows: T[] };
async function as<T>(user: string | null, text: string, params: unknown[] = []): Promise<Rows<T>> {
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${user ?? ''}', false);`);
  try { return await db.query<T>(text, params); } finally { await db.exec('reset role;'); }
}
const load = (text: string, rows: unknown[]) => db.query(text, [JSON.stringify(rows)]);
const cartJson = (cart: CartLine[]) => JSON.stringify(cart.map(c => ({ variant_id: u(c.variantId), qty: c.qty })));
const customer = { name: 'Nethmi Perera', phone: '0771234567', address: 'No. 12, Lake Road', city: 'Kandy', district: 'Kandy' };
type Placed = { place_order: { ok: boolean; order_no?: string; id?: string; total?: number; errors?: string[] } };
const place = async (cart: CartLine[], method = 'cod', promo: string | null = null, who: Record<string, string> = customer) =>
  (await as<Placed>(null, 'select place_order($1::jsonb, $2::jsonb, $3::pay_method, $4)', [cartJson(cart), JSON.stringify(who), method, promo])).rows[0]!.place_order;
const variantRow = async (id: string) => (await db.query<{ stock: number; reserved: number }>('select stock, reserved from variants where id = $1', [u(id)])).rows[0]!;
const fullPrice = doc.variants.filter(v => available(v) >= 3 && !doc.products.find(p => p.id === v.productId)!.salePrice);
const saleItem = doc.variants.find(v => available(v) >= 2 && doc.products.find(p => p.id === v.productId)!.salePrice)!;

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create schema cron;
    create function cron.schedule(name text, cron text, command text) returns bigint language sql as $$ select 1::bigint $$;
  `);
  await db.exec(sql('0001_shop.sql'));
  await db.exec(sql('0002_shop_jobs.sql'));
  await db.exec(`
    grant usage on schema public, auth to anon, authenticated;
    grant all on all tables in schema public to anon, authenticated;
    grant all on all sequences in schema public to anon, authenticated;
    grant execute on all functions in schema public, auth to anon, authenticated;
  `);
  const s = doc.settings;
  await db.query(`insert into settings (name, site, address, colombo_districts, colombo_fee, other_fee, free_over, cod_limit, low_stock_at, exchange_days, couriers)
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
  [s.brand.name, s.brand.site, s.address, s.delivery[0]!.districts, s.delivery[0]!.fee, s.otherFee, s.freeOver, s.codLimit, s.lowStockAt, s.exchangeDays, s.couriers]);
  await load(`insert into categories select * from jsonb_to_recordset($1::jsonb) as x(id text, name text, grp text, sort int)`,
    doc.categories.map(c => ({ id: c.id, name: c.name, grp: c.group, sort: c.sort })));
  await load(`insert into products (id, slug, name, category_id, price, sale_price, added_on, active)
    select * from jsonb_to_recordset($1::jsonb) as x(id uuid, slug text, name text, category_id text, price int, sale_price int, added_on date, active boolean)`,
  doc.products.map(p => ({ id: u(p.id), slug: p.slug, name: p.name, category_id: p.categoryId, price: p.price, sale_price: p.salePrice ?? null, added_on: p.addedOn, active: p.active })));
  await load(`insert into variants select * from jsonb_to_recordset($1::jsonb) as x(id uuid, product_id uuid, size text, colour text, sku text, stock int, reserved int)`,
    doc.variants.map(v => ({ id: u(v.id), product_id: u(v.productId), size: v.size, colour: v.colour, sku: v.sku, stock: v.stock, reserved: v.reserved })));
  await db.query(`insert into promos (code, percent, min_subtotal) values ('ISLAND10', 10, 800000), ('OLD20', 20, 0)`);
  await db.query(`update promos set until = current_date - 1 where code = 'OLD20'`);
  await db.query(`insert into auth.users values ($1), ($2), ($3)`, [users.owner, users.packer, users.stranger]);
  await db.query(`insert into profiles values ($1, 'owner', 'Dilini'), ($2, 'packer', 'Ruwan')`, [users.owner, users.packer]);
});

describe('pricing matches the engine', () => {
  it('quote() gives the same totals as the TypeScript quote for 60 carts', async () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const districts = ['Colombo', 'Gampaha', 'Kandy', 'Jaffna', 'Galle'];
    for (let i = 0; i < 60; i++) {
      const n = 1 + Math.floor(rnd() * 3);
      const cart = Array.from({ length: n }, () => ({ variantId: doc.variants[Math.floor(rnd() * doc.variants.length)]!.id, qty: 1 + Math.floor(rnd() * 2) }));
      const district = districts[i % districts.length]!;
      const promo = i % 3 === 0 ? 'island10' : undefined;
      const e = engineQuote(cart, doc, doc.settings, { today, district, promoCode: promo });
      const r = (await db.query<{ subtotal: number; discount: number; delivery: number; total: number; promo_ok: boolean | null }>(
        'select * from quote($1::jsonb, $2, $3)', [cartJson(cart), district, promo ?? null])).rows[0]!;
      expect([r.subtotal, r.discount, r.delivery, r.total], `cart ${i}`).toEqual([e.subtotal, e.discount, e.delivery ?? 0, e.total]);
      if (promo) expect(r.promo_ok).toBe(e.promo?.ok ?? null);
    }
  });

  it('expired and sale-only promo codes are refused with the same reasons', async () => {
    const r1 = (await db.query<{ promo_reason: string }>('select * from quote($1::jsonb, $2, $3)', [cartJson([{ variantId: fullPrice[0]!.id, qty: 1 }]), 'Kandy', 'OLD20'])).rows[0]!;
    expect(r1.promo_reason).toBe('This code is not valid');
    const r2 = (await db.query<{ promo_reason: string }>('select * from quote($1::jsonb, $2, $3)', [cartJson([{ variantId: saleItem.id, qty: 2 }]), 'Kandy', 'ISLAND10'])).rows[0]!;
    const e = engineQuote([{ variantId: saleItem.id, qty: 2 }], doc, doc.settings, { today, district: 'Kandy', promoCode: 'ISLAND10' });
    expect(r2.promo_reason).toBe(e.promo && !e.promo.ok ? e.promo.reason : '');
  });
});

describe('checkout', () => {
  it('places an order as an anonymous shopper, holds stock and queues the WhatsApp', async () => {
    const v = fullPrice[0]!;
    const before = await variantRow(v.id);
    const r = await place([{ variantId: v.id, qty: 1 }]);
    expect(r.ok).toBe(true);
    expect(r.order_no).toMatch(/^LT-\d+$/);
    expect((await variantRow(v.id)).reserved).toBe(before.reserved + 1);
    const m = await db.query<{ template: string; to_phone: string }>('select template, to_phone from messages where order_id = $1', [r.id]);
    expect(m.rows[0]).toEqual({ template: 'order_placed', to_phone: '077 123 4567' });
  });

  it('returns form errors and refuses COD over the limit', async () => {
    const bad = await place([], 'cod', null, { ...customer, phone: '123', district: '' });
    expect(bad.ok).toBe(false);
    expect(bad.errors).toEqual(expect.arrayContaining(['Enter a mobile number like 077 123 4567', 'Pick your district', 'Your bag is empty']));
    const big = doc.variants.find(v => available(v) >= 3 && doc.products.find(p => p.id === v.productId)!.price >= 850000)!;
    const cod = await place([{ variantId: big.id, qty: 3 }]);
    expect(cod.errors).toContain('Cash on delivery is for orders up to 20000 rupees');
  });

  it('never sells the last size twice', async () => {
    const v = fullPrice[1]!;
    const left = (await variantRow(v.id));
    await db.query('update variants set stock = reserved + 1 where id = $1', [u(v.id)]);
    const [a, b] = await Promise.all([place([{ variantId: v.id, qty: 1 }]), place([{ variantId: v.id, qty: 1 }])]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect([a, b].find(x => !x.ok)!.errors).toContain('Some sizes sold out while you were shopping');
    const after = await variantRow(v.id);
    expect(after.reserved).toBe(after.stock);
    expect(after.stock).toBe(left.reserved + 1);
  });

  it('shoppers cannot read orders or write prices', async () => {
    expect((await as(null, 'select * from orders')).rows).toHaveLength(0);
    expect((await as(users.stranger, 'select * from orders')).rows).toHaveLength(0);
    await as(null, `update products set price = 100`);
    expect((await db.query<{ n: number }>('select count(*)::int as n from products where price = 100')).rows[0]!.n).toBe(0);
    expect((await as(null, 'select * from products')).rows.length).toBe(doc.products.length);
  });
});

describe('order flow', () => {
  it('runs confirm, pack, ship, deliver; stock leaves the shelf on shipping', async () => {
    const v = fullPrice[2]!;
    const r = await place([{ variantId: v.id, qty: 2 }]);
    const before = await variantRow(v.id);
    for (const to of ['confirmed', 'packed']) await as(users.packer, 'select advance_order($1, $2::order_status)', [r.id, to]);
    await expect(as(users.packer, `select advance_order($1, 'shipped')`, [r.id])).rejects.toThrow(/tracking/);
    await as(users.packer, `select advance_order($1, 'shipped', 'Island Express', 'IE555')`, [r.id]);
    const shipped = await variantRow(v.id);
    expect(shipped).toEqual({ stock: before.stock - 2, reserved: before.reserved - 2 });
    await as(users.packer, `select advance_order($1, 'delivered')`, [r.id]);
    const o = (await db.query<{ status: string; payment: string }>('select status, payment from orders where id = $1', [r.id])).rows[0]!;
    expect(o).toEqual({ status: 'delivered', payment: 'paid' });
    const events = (await db.query<{ status: string }>('select status from order_events where order_id = $1 order by id', [r.id])).rows.map(x => x.status);
    expect(events).toEqual(['placed', 'confirmed', 'packed', 'shipped', 'delivered']);
    await expect(as(users.packer, 'select settle_cod($1::uuid[])', [[r.id]])).rejects.toThrow(/owner/);
    expect((await as<{ settle_cod: number }>(users.owner, 'select settle_cod($1::uuid[])', [[r.id]])).rows[0]!.settle_cod).toBe(1);
  });

  it('only allows the next step, and waits for a bank transfer before packing', async () => {
    const r = await place([{ variantId: fullPrice[3]!.id, qty: 1 }], 'bank');
    await expect(as(users.packer, `select advance_order($1, 'delivered')`, [r.id])).rejects.toThrow(/can't be marked delivered/);
    await as(users.packer, `select advance_order($1, 'confirmed')`, [r.id]);
    await expect(as(users.packer, `select advance_order($1, 'packed')`, [r.id])).rejects.toThrow(/Wait for the payment/);
    await as(users.owner, `select confirm_bank_payment($1, 'BOC 4471')`, [r.id]);
    await as(users.packer, `select advance_order($1, 'packed')`, [r.id]);
    await expect(as(null, `select advance_order($1, 'shipped', 'x', 'y')`, [r.id])).rejects.toThrow(/Not allowed/);
  });

  it('cancelling releases stock and refunds a card payment; a gateway id is never used twice', async () => {
    const v = fullPrice[4]!;
    const before = await variantRow(v.id);
    const r = await place([{ variantId: v.id, qty: 1 }], 'card');
    await db.query(`select mark_paid($1, 'PH-777')`, [r.id]);
    await db.query(`select mark_paid($1, 'PH-777')`, [r.id]); // webhook retry: no change
    await as(users.owner, `select advance_order($1, 'cancelled', null, null, 'Customer asked')`, [r.id]);
    expect((await db.query<{ payment: string }>('select payment from orders where id = $1', [r.id])).rows[0]!.payment).toBe('refunded');
    expect(await variantRow(v.id)).toEqual(before);
    const r2 = await place([{ variantId: v.id, qty: 1 }], 'card');
    await expect(db.query(`select mark_paid($1, 'PH-777')`, [r2.id])).rejects.toThrow();
  });
});

describe('tracking and exchanges', () => {
  it('tracking needs the order number and the same phone', async () => {
    const r = await place([{ variantId: fullPrice[5]!.id, qty: 1 }]);
    const ok = (await as<{ track_order: { status: string } | null }>(null, 'select track_order($1, $2)', [r.order_no!.toLowerCase(), '+94 77 123 4567'])).rows[0]!.track_order;
    expect(ok?.status).toBe('placed');
    const no = (await as<{ track_order: unknown }>(null, 'select track_order($1, $2)', [r.order_no, '0710000000'])).rows[0]!.track_order;
    expect(no).toBeNull();
  });

  it('a size exchange within the window: held, then shelf and swap move on receipt', async () => {
    // sizes no other test touches
    const used = new Set(fullPrice.slice(0, 12).flatMap(x => [x.id]));
    const v = fullPrice.slice(12).find(x => doc.variants.some(y => y.productId === x.productId && y.colour === x.colour && y.id !== x.id && !used.has(y.id) && available(y) >= 3))!;
    const swap = doc.variants.find(y => y.productId === v.productId && y.colour === v.colour && y.id !== v.id && !used.has(y.id) && available(y) >= 3)!;
    const r = await place([{ variantId: v.id, qty: 1 }]);
    for (const [to, c, t] of [['confirmed'], ['packed'], ['shipped', 'QuickDrop', 'QD1'], ['delivered']] as [string, string?, string?][]) {
      await as(users.packer, 'select advance_order($1, $2::order_status, $3, $4)', [r.id, to, c ?? null, t ?? null]);
    }
    const ret = (await as<{ request_exchange: string }>(null, 'select request_exchange($1, $2, $3, $4, $5)', [r.order_no, '0771234567', u(v.id), u(swap.id), 'Too small'])).rows[0]!.request_exchange;
    await expect(as(null, 'select request_exchange($1, $2, $3, $4, $5)', [r.order_no, '0771234567', u(v.id), u(swap.id), 'Too small'])).rejects.toThrow(/already/);
    const swapBefore = await variantRow(swap.id);
    const shelfBefore = await variantRow(v.id);
    await as(users.owner, 'select decide_return($1, true)', [ret]);
    expect((await variantRow(swap.id)).reserved).toBe(swapBefore.reserved + 1);
    await as(users.packer, 'select receive_return($1)', [ret]);
    expect((await variantRow(v.id)).stock).toBe(shelfBefore.stock + 1);
    expect(await variantRow(swap.id)).toEqual({ stock: swapBefore.stock - 1, reserved: swapBefore.reserved });
  });

  it('refuses an exchange after the window', async () => {
    const r = await place([{ variantId: fullPrice[6]!.id, qty: 1 }]);
    for (const [to, c, t] of [['confirmed'], ['packed'], ['shipped', 'QuickDrop', 'QD2'], ['delivered']] as [string, string?, string?][]) {
      await as(users.packer, 'select advance_order($1, $2::order_status, $3, $4)', [r.id, to, c ?? null, t ?? null]);
    }
    await db.query(`update order_events set at = now() - interval '9 days' where order_id = $1 and status = 'delivered'`, [r.id]);
    const other = doc.variants.find(y => y.productId === fullPrice[6]!.productId && y.id !== fullPrice[6]!.id)!;
    await expect(as(null, 'select request_exchange($1, $2, $3, $4, $5)', [r.order_no, '0771234567', u(fullPrice[6]!.id), u(other.id), 'Too big'])).rejects.toThrow(/within 7 days/);
  });
});

describe('roles and jobs', () => {
  it('the packer moves stock but cannot change prices, settings or promo codes', async () => {
    const v = fullPrice[7]!;
    const before = await variantRow(v.id);
    await as(users.packer, 'select restock($1, 4)', [u(v.id)]);
    expect((await variantRow(v.id)).stock).toBe(before.stock + 4);
    await as(users.packer, 'update settings set cod_limit = 1');
    await as(users.packer, `update promos set percent = 90`);
    expect((await db.query<{ cod_limit: number }>('select cod_limit from settings')).rows[0]!.cod_limit).toBe(2000000);
    expect((await db.query<{ percent: number }>(`select percent from promos where code = 'ISLAND10'`)).rows[0]!.percent).toBe(10);
    await as(users.owner, 'update settings set free_over = 1000000');
    expect((await db.query<{ n: number }>(`select count(*)::int as n from audit_log where action = 'settings changed'`)).rows[0]!.n).toBe(1);
    await db.query('update settings set free_over = 1200000');
  });

  it('a shelf count cannot go below what open orders hold', async () => {
    const v = fullPrice[8]!;
    await place([{ variantId: v.id, qty: 1 }]);
    const row = await variantRow(v.id);
    await expect(as(users.packer, 'select count_stock($1, $2)', [u(v.id), row.reserved - 1])).rejects.toThrow(/held for open orders/);
  });

  it('bank transfers: a reminder after a day, cancelled after three with the sizes back on sale', async () => {
    const v = fullPrice[9]!;
    const before = await variantRow(v.id);
    const late = await place([{ variantId: v.id, qty: 1 }], 'bank');
    const slow = await place([{ variantId: fullPrice[10]!.id, qty: 1 }], 'bank');
    await db.query(`update orders set placed_at = now() - interval '4 days' where id = $1`, [late.id]);
    await db.query(`update orders set placed_at = now() - interval '30 hours' where id = $1`, [slow.id]);
    const r = (await db.query<{ reminded: number; cancelled: number }>('select * from bank_transfer_followup()')).rows[0]!;
    expect(r.cancelled).toBeGreaterThanOrEqual(1);
    expect(r.reminded).toBeGreaterThanOrEqual(1);
    expect((await db.query<{ status: string }>('select status from orders where id = $1', [late.id])).rows[0]!.status).toBe('cancelled');
    expect((await db.query<{ status: string }>('select status from orders where id = $1', [slow.id])).rows[0]!.status).toBe('placed');
    expect(await variantRow(v.id)).toEqual(before);
    const again = (await db.query<{ reminded: number }>('select * from bank_transfer_followup()')).rows[0]!;
    expect(again.reminded).toBe(0);
  });
});
