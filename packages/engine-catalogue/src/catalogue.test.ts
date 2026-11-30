import { describe, expect, it } from 'vitest';
import { rupees } from '@demo/engine-membership';
import {
  advance, approveReturn, available, customers, lowStock, markPaid, moneyState, normalPhone, paymentMix, placeOrder,
  productStock, quote, receiveReturn, received, rejectReturn, release, requestReturn, reserve, returnBlock, returnRate,
  salesByDay, setCount, settleCod, sizeMix, stepBlock, todayKpis, topProducts, zoneFee,
  type Catalogue, type Customer, type Order, type Product, type ShopSettings, type Variant,
} from './index.ts';

const settings: ShopSettings = {
  delivery: [{ zone: 'colombo', districts: ['Colombo', 'Gampaha'], fee: rupees(350) }],
  otherFee: rupees(450),
  freeOver: rupees(12000),
  codLimit: rupees(20000),
  lowStockAt: 2,
  exchangeDays: 7,
  promos: [
    { code: 'ISLAND10', percent: 10, minSubtotal: rupees(8000), active: true },
    { code: 'OLD20', percent: 20, minSubtotal: 0, active: true, until: '2026-10-31' },
  ],
};

const product = (over: Partial<Product>): Product => ({
  id: 'p', slug: 'p', name: 'Item', categoryId: 'c', description: '', fabric: 'Linen', care: '', price: rupees(5000),
  images: [], tags: [], addedOn: '2026-11-01', active: true, ...over,
});
const variant = (id: string, productId: string, size: string, stock: number, colour = 'Sand'): Variant =>
  ({ id, productId, size, colour, sku: id.toUpperCase(), stock, reserved: 0 });

const products: Product[] = [
  product({ id: 'dress', name: 'Linen wrap dress', price: rupees(8500) }),
  product({ id: 'shirt', name: 'Linen shirt', price: rupees(5000), salePrice: rupees(3500) }),
  product({ id: 'skirt', name: 'Batik skirt', price: rupees(4500) }),
];
const variants: Variant[] = [
  variant('d-s', 'dress', 'S', 3), variant('d-m', 'dress', 'M', 1), variant('d-l', 'dress', 'L', 0),
  variant('d-m-i', 'dress', 'M', 4, 'Indigo'),
  variant('s-m', 'shirt', 'M', 10), variant('s-l', 'shirt', 'L', 2),
  variant('k-m', 'skirt', 'M', 6),
];
const cat: Pick<Catalogue, 'products' | 'variants'> = { products, variants };
const today = '2026-11-30';
const at = '2026-11-30T10:15';

const customer: Customer = { name: 'Nethmi Perera', phone: '077 123 4567', address: 'No. 12, Lake Road', city: 'Kandy', district: 'Kandy' };
const ctx = (n = 1) => ({ id: `o${n}`, no: `LT-${1000 + n}`, at, today });

const place = (cart: { variantId: string; qty: number }[], over: Partial<Parameters<typeof placeOrder>[0]> = {}, vs = variants) => {
  const r = placeOrder({ cart, customer, method: 'cod', ...over }, { products, variants: vs }, settings, ctx());
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r;
};

describe('stock', () => {
  it('reserves all or nothing, so the last item is never sold twice', () => {
    const first = reserve(variants, [{ variantId: 'd-m', qty: 1 }]);
    expect(first.shortages).toEqual([]);
    expect(available(first.variants.find(v => v.id === 'd-m')!)).toBe(0);
    // a second shopper wants the same last dress plus a shirt: nothing is held
    const second = reserve(first.variants, [{ variantId: 's-m', qty: 1 }, { variantId: 'd-m', qty: 1 }]);
    expect(second.shortages).toEqual([{ variantId: 'd-m', wanted: 1, available: 0 }]);
    expect(second.variants).toBe(first.variants);
  });

  it('merges the same size added twice before checking stock', () => {
    const r = reserve(variants, [{ variantId: 'd-s', qty: 2 }, { variantId: 'd-s', qty: 2 }]);
    expect(r.shortages[0]).toMatchObject({ wanted: 4, available: 3 });
  });

  it('releases held stock on cancel and never goes below zero', () => {
    const held = reserve(variants, [{ variantId: 'd-s', qty: 2 }]).variants;
    const back = release(held, [{ variantId: 'd-s', qty: 5 }]);
    expect(back.find(v => v.id === 'd-s')).toMatchObject({ stock: 3, reserved: 0 });
  });

  it('a shelf count cannot drop below what open orders hold', () => {
    const held = reserve(variants, [{ variantId: 'd-s', qty: 2 }]).variants;
    expect(() => setCount(held, 'd-s', 1)).toThrow(/held for open orders/);
    expect(setCount(held, 'd-s', 5).find(v => v.id === 'd-s')!.stock).toBe(5);
  });

  it('gives the product page sizes in order for one colour, and the low-stock list', () => {
    const ps = productStock('dress', variants);
    expect(ps.colours).toEqual(['Sand', 'Indigo']);
    expect(ps.sizes).toEqual([{ size: 'S', available: 3 }, { size: 'M', available: 1 }, { size: 'L', available: 0 }]);
    expect(productStock('dress', variants, 'Indigo').sizes).toEqual([{ size: 'M', available: 4 }]);
    expect(lowStock(variants, settings).map(v => v.id)).toEqual(['d-l', 'd-m', 's-l']);
  });
});

describe('pricing', () => {
  it('uses the sale price and shows the saving', () => {
    const q = quote([{ variantId: 's-m', qty: 2 }], cat, settings, { today });
    expect(q.subtotal).toBe(rupees(7000));
    expect(q.saleSaving).toBe(rupees(3000));
    expect(q.delivery).toBeNull(); // no district yet
  });

  it('applies a promo code to full-price items only', () => {
    const q = quote([{ variantId: 'd-s', qty: 1 }, { variantId: 's-m', qty: 1 }], cat, settings, { today, promoCode: 'island10' });
    expect(q.subtotal).toBe(rupees(12000));
    expect(q.discount).toBe(rupees(850)); // 10% of the 8,500 dress, not the sale shirt
    const onlySale = quote([{ variantId: 's-m', qty: 3 }], cat, settings, { today, promoCode: 'ISLAND10' });
    expect(onlySale.promo).toEqual({ ok: false, reason: 'Sale items are already reduced' });
  });

  it('checks the minimum spend and expiry of a code', () => {
    expect(quote([{ variantId: 'k-m', qty: 1 }], cat, settings, { today, promoCode: 'ISLAND10' }).promo)
      .toMatchObject({ ok: false, reason: expect.stringContaining('8000') });
    expect(quote([{ variantId: 'k-m', qty: 1 }], cat, settings, { today, promoCode: 'OLD20' }).promo)
      .toMatchObject({ ok: false, reason: 'This code is not valid' });
  });

  it('charges delivery by district and makes it free over the threshold', () => {
    expect(zoneFee('colombo', settings)).toBe(rupees(350));
    expect(zoneFee('Anuradhapura', settings)).toBe(rupees(450));
    const small = quote([{ variantId: 'k-m', qty: 1 }], cat, settings, { today, district: 'Gampaha' });
    expect(small).toMatchObject({ delivery: rupees(350), total: rupees(4850), freeDeliveryGap: rupees(7500) });
    const big = quote([{ variantId: 'd-s', qty: 1 }, { variantId: 'k-m', qty: 1 }], cat, settings, { today, district: 'Jaffna' });
    expect(big).toMatchObject({ delivery: 0, freeDelivery: true, total: rupees(13000) });
  });

  it('free delivery is checked after the promo discount', () => {
    // 8,500 + 4,500 = 13,000, minus 10% of 13,000 = 11,700: below 12,000, so delivery is charged
    const q = quote([{ variantId: 'd-s', qty: 1 }, { variantId: 'k-m', qty: 1 }], cat, settings, { today, promoCode: 'ISLAND10', district: 'Kandy' });
    expect(q).toMatchObject({ discount: rupees(1300), delivery: rupees(450), total: rupees(12150) });
  });

  it('blocks cash on delivery over the limit', () => {
    const q = quote([{ variantId: 'd-m-i', qty: 3 }], cat, settings, { today, district: 'Kandy' });
    expect(q.total).toBe(rupees(25500));
    expect(q.codAllowed).toBe(false);
  });
});

describe('placing an order', () => {
  it('normalises Sri Lankan mobile numbers', () => {
    expect(normalPhone('0771234567')).toBe('077 123 4567');
    expect(normalPhone('+94 77 123 4567')).toBe('077 123 4567');
    expect(normalPhone('011 234 5678')).toBeNull();
  });

  it('copies names and prices into the order and holds the stock', () => {
    const r = place([{ variantId: 'd-s', qty: 1 }, { variantId: 's-m', qty: 2 }]);
    expect(r.order).toMatchObject({ orderNo: 'LT-1001', status: 'placed', payment: 'pending', subtotal: rupees(15500), delivery: 0, total: rupees(15500) });
    expect(r.order.lines[1]).toMatchObject({ name: 'Linen shirt', size: 'M', unitPrice: rupees(3500), listPrice: rupees(5000) });
    expect(r.variants.find(v => v.id === 's-m')!.reserved).toBe(2);
  });

  it('refuses a bad form, an empty bag, COD over the limit and sold-out sizes', () => {
    const bad = placeOrder({ cart: [], customer: { ...customer, phone: '123', district: '' }, method: 'cod' }, cat, settings, ctx());
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors).toEqual(expect.arrayContaining(['Enter a mobile number like 077 123 4567', 'Pick your district', 'Your bag is empty']));
    const cod = placeOrder({ cart: [{ variantId: 'd-m-i', qty: 3 }], customer, method: 'cod' }, cat, settings, ctx());
    expect(cod.ok).toBe(false);
    const gone = placeOrder({ cart: [{ variantId: 'd-l', qty: 1 }], customer, method: 'card' }, cat, settings, ctx());
    expect(gone).toMatchObject({ ok: false, shortages: [{ variantId: 'd-l', wanted: 1, available: 0 }] });
  });
});

describe('order flow', () => {
  const run = (o: Order, vs: Variant[], steps: [Parameters<typeof advance>[2], Partial<Parameters<typeof advance>[3]>?][]) =>
    steps.reduce((acc, [to, extra]) => advance(acc.order, acc.variants, to, { at, by: 'Owner', ...extra }), { order: o, variants: vs });

  it('moves a COD order to delivered and ships the stock', () => {
    const r = place([{ variantId: 'd-s', qty: 2 }]);
    const done = run(r.order, r.variants, [['confirmed'], ['packed'], ['shipped', { courier: 'Island Express', trackingNo: 'IE123' }], ['delivered']]);
    expect(done.order.timeline.map(t => t.status)).toEqual(['placed', 'confirmed', 'packed', 'shipped', 'delivered']);
    expect(done.variants.find(v => v.id === 'd-s')).toMatchObject({ stock: 1, reserved: 0 });
    expect(done.order.trackingNo).toBe('IE123');
  });

  it('only allows the next steps', () => {
    const r = place([{ variantId: 'd-s', qty: 1 }]);
    expect(stepBlock(r.order, 'delivered')).toMatch(/can't be marked delivered/);
    const shipped = run(r.order, r.variants, [['confirmed'], ['packed']]);
    expect(stepBlock(shipped.order, 'shipped')).toBe('Add the courier and tracking number');
  });

  it('waits for a bank transfer before packing', () => {
    const r = place([{ variantId: 'k-m', qty: 1 }], { method: 'bank' });
    const conf = run(r.order, r.variants, [['confirmed']]);
    expect(stepBlock(conf.order, 'packed')).toBe('Wait for the payment before packing');
    const paid = markPaid(conf.order, at, 'slip-001', 'Owner');
    expect(moneyState(paid)).toBe('paid');
    expect(stepBlock(paid, 'packed')).toBeNull();
  });

  it('cancelling releases stock and refunds an online payment', () => {
    const r = place([{ variantId: 'd-m', qty: 1 }], { method: 'card' });
    const paid = markPaid(r.order, at, 'PH-1');
    const c = advance(paid, r.variants, 'cancelled', { at, by: 'Owner', note: 'Customer asked' });
    expect(c.order.payment).toBe('refunded');
    expect(available(c.variants.find(v => v.id === 'd-m')!)).toBe(1);
    expect(() => advance(c.order, c.variants, 'confirmed', { at, by: 'Owner' })).toThrow();
  });

  it('tracks COD cash from the courier until it is settled', () => {
    const r = place([{ variantId: 'k-m', qty: 1 }]);
    expect(moneyState(r.order)).toBe('cod_due');
    const d = run(r.order, r.variants, [['confirmed'], ['packed'], ['shipped', { courier: 'QuickDrop', trackingNo: 'Q9' }], ['delivered']]);
    expect(moneyState(d.order)).toBe('with_courier');
    expect(received(d.order)).toBe(0);
    const [settled] = settleCod([d.order], [d.order.id], '2026-12-05T11:00');
    expect(moneyState(settled!)).toBe('paid');
    expect(received(settled!)).toBe(d.order.total);
  });
});

describe('exchanges and returns', () => {
  const delivered = (vs = variants) => {
    const r = place([{ variantId: 'd-s', qty: 1 }, { variantId: 'k-m', qty: 1 }], {}, vs);
    let o = r.order; let v = r.variants;
    for (const [to, extra] of [['confirmed', {}], ['packed', {}], ['shipped', { courier: 'Island Express', trackingNo: 'T1' }], ['delivered', {}]] as const) {
      const n = advance(o, v, to, { at: '2026-11-20T10:00', by: 'Owner', ...extra }); o = n.order; v = n.variants;
    }
    return { order: o, variants: v };
  };

  it('opens for 7 days after delivery', () => {
    const { order } = delivered();
    expect(returnBlock(order, '2026-11-27', settings)).toBeNull();
    expect(returnBlock(order, '2026-11-28', settings)).toMatch(/within 7 days/);
  });

  it('exchanges a size: holds the new size, puts the old one back on the shelf', () => {
    const { order, variants: vs } = delivered();
    const req = requestReturn(order, { type: 'exchange', reason: 'Too small', lines: [{ variantId: 'd-s', qty: 1, swapTo: 'd-m' }] },
      [], vs, settings, { id: 'r1', at: '2026-11-24T09:00' });
    const ok = approveReturn(req, vs);
    expect(available(ok.variants.find(v => v.id === 'd-m')!)).toBe(0);
    const back = receiveReturn(ok.ret, ok.variants);
    expect(back.ret.status).toBe('closed');
    expect(back.variants.find(v => v.id === 'd-s')!.stock).toBe(3); // 3 - 1 sold + 1 back
    expect(back.variants.find(v => v.id === 'd-m')).toMatchObject({ stock: 0, reserved: 0 });
  });

  it('money back only for faulty items, and faulty items stay off the shelf', () => {
    const { order, variants: vs } = delivered();
    const req = (reason: string) => requestReturn(order, { type: 'refund', reason, lines: [{ variantId: 'k-m', qty: 1 }] }, [], vs, settings, { id: 'r2', at: '2026-11-22T09:00' });
    expect(() => req('Changed my mind')).toThrow(/faulty/);
    const r = req('faulty');
    expect(r.refund).toBe(rupees(4500));
    const done = receiveReturn(approveReturn(r, vs).ret, vs);
    expect(done.variants.find(v => v.id === 'k-m')!.stock).toBe(5); // not restocked
  });

  it('cannot send back more than was bought; rejecting frees the held size', () => {
    const { order, variants: vs } = delivered();
    const first = requestReturn(order, { type: 'exchange', reason: 'Size', lines: [{ variantId: 'd-s', qty: 1, swapTo: 'd-m-i' }] }, [], vs, settings, { id: 'r3', at: '2026-11-21T09:00' });
    expect(() => requestReturn(order, { type: 'exchange', reason: 'Size', lines: [{ variantId: 'd-s', qty: 1, swapTo: 'd-m' }] }, [first], vs, settings, { id: 'r4', at: '2026-11-21T09:00' }))
      .toThrow(/Only 0/);
    const held = approveReturn(first, vs);
    const no = rejectReturn(held.ret, held.variants);
    expect(no.variants.find(v => v.id === 'd-m-i')!.reserved).toBe(0);
  });
});

describe('reports', () => {
  const mk = (n: number, day: string, over: Partial<Order> = {}): Order => {
    const r = placeOrder({ cart: [{ variantId: n % 2 ? 's-m' : 'k-m', qty: 1 }], customer: { ...customer, phone: `077 000 000${n % 3}` }, method: n % 2 ? 'cod' : 'card' },
      cat, settings, { id: `o${n}`, no: `LT-${n}`, at: `${day}T10:00`, today: day });
    if (!r.ok) throw new Error(r.errors[0]);
    return { ...r.order, ...over };
  };
  const orders = [
    mk(1, '2026-11-28'), mk(2, '2026-11-28', { payment: 'paid' }), mk(3, '2026-11-29', { status: 'cancelled' }),
    mk(4, today, { payment: 'paid', status: 'confirmed' }), mk(5, today, { status: 'packed' }), mk(6, today),
  ];

  it('today: orders, sales and the work queue', () => {
    const k = todayKpis(orders, today);
    expect(k).toMatchObject({ orders: 3, toConfirm: 3, toPack: 1, toShip: 1, awaitingPayment: 1 });
    expect(k.sales).toBe(orders.slice(3).reduce((t, o) => t + o.total, 0));
  });

  it('sales by day skip cancelled orders and fill empty days', () => {
    const rows = salesByDay(orders, '2026-11-27', today);
    expect(rows.map(r => r.orders)).toEqual([0, 2, 0, 3]);
  });

  it('top products, size and payment mix, customers by phone', () => {
    expect(topProducts(orders, '2026-11-01', today)[0]).toMatchObject({ name: 'Batik skirt', qty: 3 });
    expect(sizeMix(orders, '2026-11-01', today)).toEqual([{ size: 'M', qty: 5 }]);
    expect(paymentMix(orders, '2026-11-01', today).map(p => p.method).sort()).toEqual(['card', 'cod']);
    const cs = customers(orders);
    expect(cs).toHaveLength(3);
    expect(cs.reduce((t, c) => t + c.orders, 0)).toBe(5);
  });

  it('return rate counts delivered orders that came back', () => {
    const d = orders.map(o => ({ ...o, status: 'delivered' as const }));
    expect(returnRate(d, [{ id: 'r', orderId: 'o1', requestedAt: at, type: 'exchange', reason: 'Size', lines: [], status: 'requested' }], '2026-11-01', today)).toBe(17);
  });
});
