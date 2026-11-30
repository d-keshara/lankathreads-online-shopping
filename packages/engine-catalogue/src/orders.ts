// Order flow: placed, confirmed, packed, shipped, delivered; or cancelled
// before it ships. Every step is stamped on the timeline the customer sees on
// the tracking page. Stock moves with the order: held when placed, released
// on cancel, taken off the shelf when shipped.

import type { Cents, CartLine, Catalogue, Customer, DateKey, Order, OrderStatus, PayMethod, ShopSettings, Stamp, Variant } from './types.ts';
import { reserve, release, ship, type Shortage } from './stock.ts';
import { methodBlock, quote } from './pricing.ts';

export const orderNo = (n: number) => `LT-${1000 + n}`;

const NEXT: Record<OrderStatus, OrderStatus[]> = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

export const STATUS_ORDER: OrderStatus[] = ['placed', 'confirmed', 'packed', 'shipped', 'delivered'];

export const nextSteps = (o: Order): OrderStatus[] => NEXT[o.status];

/** Sri Lankan mobile: 07X XXX XXXX, with or without spaces or +94. */
export function normalPhone(raw: string): string | null {
  let d = raw.replace(/[^\d+]/g, '');
  if (d.startsWith('+94')) d = `0${d.slice(3)}`;
  else if (d.startsWith('94') && d.length === 11) d = `0${d.slice(2)}`;
  return /^07\d{8}$/.test(d) ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : null;
}

export interface PlaceInput {
  cart: CartLine[];
  customer: Customer;
  method: PayMethod;
  promoCode?: string;
  note?: string;
}

export type PlaceResult =
  | { ok: true; order: Order; variants: Variant[] }
  | { ok: false; errors: string[]; shortages: Shortage[] };

export function placeOrder(input: PlaceInput, catalogue: Pick<Catalogue, 'products' | 'variants'>, settings: ShopSettings,
  ctx: { id: string; no: string; at: Stamp; today: DateKey }): PlaceResult {
  const errors: string[] = [];
  const c = input.customer;
  const phone = normalPhone(c.phone);
  if (!c.name.trim()) errors.push('Enter your name');
  if (!phone) errors.push('Enter a mobile number like 077 123 4567');
  if (!c.address.trim() || !c.city.trim()) errors.push('Enter the delivery address and town');
  if (!c.district.trim()) errors.push('Pick your district');
  const q = quote(input.cart, catalogue, settings, { today: ctx.today, promoCode: input.promoCode, district: c.district });
  if (!q.lines.length) errors.push('Your bag is empty');
  if (q.promo && !q.promo.ok) errors.push(q.promo.reason);
  const block = methodBlock(input.method, q, settings);
  if (block) errors.push(block);
  const held = reserve(catalogue.variants, input.cart);
  if (held.shortages.length) errors.push('Some sizes sold out while you were shopping');
  if (errors.length) return { ok: false, errors, shortages: held.shortages };

  const order: Order = {
    id: ctx.id, orderNo: ctx.no, placedAt: ctx.at,
    customer: { ...c, name: c.name.trim(), phone: phone!, address: c.address.trim(), city: c.city.trim() },
    lines: q.lines.map(l => ({
      variantId: l.variant.id, productId: l.product.id, name: l.product.name, size: l.variant.size, colour: l.variant.colour,
      qty: l.qty, unitPrice: l.unit, listPrice: l.list,
    })),
    subtotal: q.subtotal, discount: q.discount, promoCode: q.promo?.ok ? q.promo.promo.code : undefined,
    delivery: q.delivery ?? 0, total: q.total, method: input.method, payment: 'pending',
    status: 'placed', timeline: [{ status: 'placed', at: ctx.at, by: 'Customer' }],
    note: input.note?.trim() || undefined,
  };
  return { ok: true, order, variants: held.variants };
}

const linesOf = (o: Order): CartLine[] => o.lines.map(l => ({ variantId: l.variantId, qty: l.qty }));

/** Why the order can't move to `to` right now, or null if it can. */
export function stepBlock(o: Order, to: OrderStatus, extra: { courier?: string; trackingNo?: string } = {}): string | null {
  if (!NEXT[o.status].includes(to)) return `A ${o.status} order can't be marked ${to}`;
  if (to === 'packed' && o.method !== 'cod' && o.payment !== 'paid') return 'Wait for the payment before packing';
  if (to === 'shipped' && (!extra.courier?.trim() || !extra.trackingNo?.trim())) return 'Add the courier and tracking number';
  return null;
}

export function advance(o: Order, variants: Variant[], to: OrderStatus,
  by: { at: Stamp; by: string; courier?: string; trackingNo?: string; note?: string }): { order: Order; variants: Variant[] } {
  const block = stepBlock(o, to, by);
  if (block) throw new Error(block);
  let next: Order = { ...o, status: to, timeline: [...o.timeline, { status: to, at: by.at, by: by.by, note: by.note }] };
  let vs = variants;
  if (to === 'cancelled') {
    vs = release(variants, linesOf(o));
    if (o.payment === 'paid') next = { ...next, payment: 'refunded' }; // paid online, money goes back
  }
  if (to === 'shipped') {
    vs = ship(variants, linesOf(o));
    next = { ...next, courier: by.courier!.trim(), trackingNo: by.trackingNo!.trim() };
  }
  if (to === 'delivered' && o.method === 'cod') next = { ...next, payment: 'paid', paidAt: by.at }; // cash to the courier
  return { order: next, variants: vs };
}

/** Card, LankaQR or a checked bank slip. */
export function markPaid(o: Order, at: Stamp, ref: string, by = 'Gateway'): Order {
  if (o.status === 'cancelled') throw new Error('This order was cancelled');
  if (o.method === 'cod') throw new Error('Cash on delivery is paid to the courier');
  if (o.payment === 'paid') return o;
  return { ...o, payment: 'paid', paidAt: at, paymentRef: ref, timeline: [...o.timeline, { status: 'paid', at, by }] };
}

export const markFailed = (o: Order): Order => (o.payment === 'pending' ? { ...o, payment: 'failed' } : o);

/** The courier paid over the cash it collected for these delivered COD orders. */
export function settleCod(orders: Order[], ids: string[], at: Stamp): Order[] {
  const pick = new Set(ids);
  return orders.map(o => (pick.has(o.id) && o.method === 'cod' && o.status === 'delivered' && !o.codSettledAt
    ? { ...o, codSettledAt: at, timeline: [...o.timeline, { status: 'cod_settled' as const, at, by: 'Owner' }] }
    : o));
}

export type MoneyState = 'paid' | 'awaiting' | 'cod_due' | 'with_courier' | 'refunded' | 'failed' | 'none';

/** Where the money for an order is, for the owner's lists and reports. */
export function moneyState(o: Order): MoneyState {
  if (o.payment === 'refunded') return 'refunded';
  if (o.status === 'cancelled') return 'none';
  if (o.method === 'cod') return o.status !== 'delivered' ? 'cod_due' : o.codSettledAt ? 'paid' : 'with_courier';
  if (o.payment === 'failed') return 'failed';
  return o.payment === 'paid' ? 'paid' : 'awaiting';
}

/** Money that is actually in the shop's hands. */
export const received = (o: Order): Cents => (moneyState(o) === 'paid' ? o.total : 0);
