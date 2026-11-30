// Store behaviour on top of the real Lanka Threads seed (memory fallback, no browser needed).
import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, colomboNow, daysBetween } from '@demo/engine-membership';
import { available, moneyState, salesByDay, todayKpis, type Customer } from '@demo/engine-catalogue';
import { store } from './store.ts';
import { buildSeed } from './seed.ts';

const today = () => colomboNow().date;
const customer: Customer = { name: 'Nethmi Perera', phone: '0771234567', address: 'No. 12, Lake Road', city: 'Kandy', district: 'Kandy' };
type Doc = Awaited<ReturnType<typeof store.snapshot>>;
const inStock = (doc: Doc, n = 1) => doc.variants.find(v => available(v) >= n && doc.products.find(p => p.id === v.productId)!.salePrice === undefined)!;

beforeEach(async () => { await store.reset(); });

describe('Lanka Threads seed', () => {
  it('is deterministic for the day', () => {
    const a = buildSeed();
    const b = buildSeed();
    expect(a.orders.map(o => o.orderNo + o.total)).toEqual(b.orders.map(o => o.orderNo + o.total));
    expect(a.variants.map(v => v.stock)).toEqual(b.variants.map(v => v.stock));
  });

  it('looks like a real small online shop', async () => {
    const doc = await store.snapshot();
    expect(doc.products).toHaveLength(21);
    expect(doc.variants.length).toBeGreaterThan(150);
    expect(doc.orders.length).toBeGreaterThan(800);
    expect(doc.variants.some(v => available(v) === 0)).toBe(true);
    expect(doc.variants.some(v => available(v) > 0 && available(v) <= 2)).toBe(true);
    // never more held than on the shelf
    expect(doc.variants.every(v => v.reserved <= v.stock)).toBe(true);
    const days = salesByDay(doc.orders, addDays(today(), -29), today());
    expect(days.filter(d => d.orders === 0).length).toBeLessThanOrEqual(1);
    const methods = new Set(doc.orders.map(o => o.method));
    expect([...methods].sort()).toEqual(['bank', 'card', 'cod', 'lankaqr']);
  });

  it('has a live work queue and money with the couriers', async () => {
    const doc = await store.snapshot();
    const k = todayKpis(doc.orders, today());
    expect(k.toPack + k.toShip).toBeGreaterThan(3);
    expect(k.withCourier).toBeGreaterThan(0);
    expect(doc.orders.some(o => o.method === 'cod' && moneyState(o) === 'paid')).toBe(true);
    expect(doc.orders.some(o => moneyState(o) === 'awaiting' && o.method === 'bank')).toBe(true);
    expect(doc.returns.length).toBeGreaterThan(0);
    expect(doc.messages.length).toBeGreaterThan(50);
  });

  it('keeps every timeline in order and nothing in the future', async () => {
    const doc = await store.snapshot();
    const now = colomboNow().stamp;
    for (const o of doc.orders) {
      const ats = o.timeline.map(t => t.at);
      expect([...ats].sort()).toEqual(ats);
      expect(ats.every(a => a <= now)).toBe(true);
      if (o.status === 'shipped' || o.status === 'delivered') expect(o.trackingNo).toBeTruthy();
      if (o.method === 'bank' && o.payment !== 'paid') expect(['placed', 'confirmed', 'cancelled']).toContain(o.status);
    }
  });
});

describe('Lanka Threads store', () => {
  it('places an order, holds stock and sends the WhatsApp confirmation', async () => {
    let doc = await store.snapshot();
    const v = inStock(doc);
    const before = v.reserved;
    const r = await store.placeOrder({ cart: [{ variantId: v.id, qty: 1 }], customer, method: 'cod' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    doc = await store.snapshot();
    expect(r.order.orderNo).toBe(`LT-${1000 + doc.orders.length}`);
    expect(doc.variants.find(x => x.id === v.id)!.reserved).toBe(before + 1);
    expect(doc.messages[0]).toMatchObject({ template: 'order_placed', orderId: r.order.id, to: '077 123 4567' });
    expect(await store.findOrder(r.order.orderNo.toLowerCase(), '+94 77 123 4567')).toMatchObject({ id: r.order.id });
    expect(await store.findOrder(r.order.orderNo, '0710000000')).toBeNull();
  });

  it('returns form errors instead of throwing', async () => {
    const doc = await store.snapshot();
    const sold = doc.variants.find(v => available(v) === 0)!;
    const r = await store.placeOrder({ cart: [{ variantId: sold.id, qty: 1 }], customer, method: 'card' });
    expect(r).toMatchObject({ ok: false, shortages: [{ variantId: sold.id }] });
  });

  it('runs a card order through payment, packing, shipping and delivery', async () => {
    const doc = await store.snapshot();
    const v = inStock(doc);
    const r = await store.placeOrder({ cart: [{ variantId: v.id, qty: 1 }], customer, method: 'card' });
    if (!r.ok) throw new Error(r.errors.join());
    await store.paymentResult(r.order.id, true, 'PH-TEST');
    for (const to of ['confirmed', 'packed'] as const) await store.advanceOrder(r.order.id, to, { actor: 'Owner' });
    await expect(store.advanceOrder(r.order.id, 'shipped', { actor: 'Owner' })).rejects.toThrow(/tracking/);
    await store.advanceOrder(r.order.id, 'shipped', { actor: 'Owner', courier: 'Island Express', trackingNo: 'IE555' });
    const o = await store.advanceOrder(r.order.id, 'delivered', { actor: 'Courier' });
    expect(o.timeline.map(t => t.status)).toEqual(['placed', 'paid', 'confirmed', 'packed', 'shipped', 'delivered']);
    const after = await store.snapshot();
    const nv = after.variants.find(x => x.id === v.id)!;
    expect(nv.stock).toBe(v.stock - 1);
    expect(nv.reserved).toBe(v.reserved);
    expect(after.messages.slice(0, 3).map(m => m.template)).toEqual(['order_delivered', 'order_shipped', 'order_paid']);
    expect(after.stockMoves[0]).toMatchObject({ variantId: v.id, qty: -1, reason: 'sale' });
  });

  it('confirms a bank slip, and settles COD from the courier', async () => {
    let doc = await store.snapshot();
    const bank = doc.orders.find(o => o.method === 'bank' && moneyState(o) === 'awaiting')!;
    await store.attachSlip(bank.id, 'slip.jpg');
    const paid = await store.confirmBankPayment(bank.id, 'BOC 4471', 'Owner');
    expect(moneyState(paid)).toBe('paid');
    doc = await store.snapshot();
    const cod = doc.orders.filter(o => moneyState(o) === 'with_courier');
    await store.settleCod(cod.map(o => o.id), 'Owner');
    doc = await store.snapshot();
    expect(todayKpis(doc.orders, today()).withCourier).toBe(0);
  });

  it('cancelling a paid order releases stock and messages the refund', async () => {
    const doc = await store.snapshot();
    const v = inStock(doc);
    const r = await store.placeOrder({ cart: [{ variantId: v.id, qty: 1 }], customer, method: 'lankaqr' });
    if (!r.ok) throw new Error(r.errors.join());
    await store.paymentResult(r.order.id, true);
    const c = await store.advanceOrder(r.order.id, 'cancelled', { actor: 'Owner', note: 'Customer asked' });
    expect(c.payment).toBe('refunded');
    const after = await store.snapshot();
    expect(after.variants.find(x => x.id === v.id)!.reserved).toBe(v.reserved);
    expect(after.messages[0]!.body).toMatch(/goes back to your card/);
  });

  it('handles the seeded exchange through to the shelf', async () => {
    const doc = await store.snapshot();
    const approved = doc.returns.find(r => r.status === 'approved');
    const requested = doc.returns.find(r => r.status === 'requested');
    if (requested) expect((await store.approveReturn(requested.id, 'Owner')).status).toBe('approved');
    if (approved) {
      const line = approved.lines[0]!;
      const before = doc.variants.find(v => v.id === line.variantId)!.stock;
      await store.receiveReturn(approved.id, 'Owner');
      const after = await store.snapshot();
      expect(after.variants.find(v => v.id === line.variantId)!.stock).toBe(before + 1);
      expect(after.returns.find(r => r.id === approved.id)!.status).toBe('closed');
    }
    expect(approved ?? requested).toBeTruthy();
  });

  it('restocks, counts and edits products', async () => {
    const doc = await store.snapshot();
    const v = doc.variants[0]!;
    await store.restock(v.id, 5, 'Owner');
    await store.countStock(v.id, v.reserved, 'Owner');
    let after = await store.snapshot();
    expect(after.variants[0]!.stock).toBe(v.reserved);
    const p = doc.products[0]!;
    await expect(store.saveProduct({ ...p, salePrice: p.price }, after.variants.filter(x => x.productId === p.id), 'Owner')).rejects.toThrow(/lower/);
    await store.saveProduct({ ...p, name: 'Mirissa sun dress II' }, after.variants.filter(x => x.productId === p.id), 'Owner');
    after = await store.snapshot();
    expect(after.products[0]!.name).toBe('Mirissa sun dress II');
    expect(after.variants.filter(x => x.productId === p.id).map(x => x.reserved)).toEqual(doc.variants.filter(x => x.productId === p.id).map(x => x.reserved));
  });

  it('seed exchanges were asked for within the exchange window', async () => {
    const doc = await store.snapshot();
    for (const r of doc.returns) {
      const o = doc.orders.find(x => x.id === r.orderId)!;
      const on = o.timeline.find(t => t.status === 'delivered')!.at.slice(0, 10);
      expect(daysBetween(on, r.requestedAt.slice(0, 10))).toBeLessThanOrEqual(doc.settings.exchangeDays);
    }
  });
});
