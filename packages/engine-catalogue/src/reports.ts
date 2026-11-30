// Numbers for the owner's Today page and reports. Cancelled orders never count
// as sales; refunds come off the day they were placed.

import { addDays } from '@demo/engine-membership';
import type { Cents, DateKey, Order, PayMethod, ReturnRequest } from './types.ts';
import { moneyState } from './orders.ts';
import { sizeRank } from './stock.ts';

export const counts = (o: Order) => o.status !== 'cancelled' && o.payment !== 'refunded' && o.payment !== 'failed';
const dayOf = (o: Order): DateKey => o.placedAt.slice(0, 10);

export interface TodayKpis {
  orders: number;
  sales: Cents;
  toConfirm: number; // new, not looked at yet
  toPack: number; // confirmed and ready (paid, or COD)
  toShip: number; // packed, waiting for the courier
  awaitingPayment: number; // bank transfers and unfinished online payments
  withCourier: Cents; // COD cash the couriers still hold
}

export function todayKpis(orders: Order[], today: DateKey): TodayKpis {
  const live = orders.filter(o => o.status !== 'cancelled');
  const todays = orders.filter(o => dayOf(o) === today && counts(o));
  return {
    orders: todays.length,
    sales: todays.reduce((t, o) => t + o.total, 0),
    toConfirm: live.filter(o => o.status === 'placed').length,
    toPack: live.filter(o => o.status === 'confirmed' && (o.method === 'cod' || o.payment === 'paid')).length,
    toShip: live.filter(o => o.status === 'packed').length,
    awaitingPayment: live.filter(o => moneyState(o) === 'awaiting').length,
    withCourier: live.filter(o => moneyState(o) === 'with_courier').reduce((t, o) => t + o.total, 0),
  };
}

export function salesByDay(orders: Order[], from: DateKey, to: DateKey): { date: DateKey; orders: number; sales: Cents }[] {
  const out: { date: DateKey; orders: number; sales: Cents }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, orders: 0, sales: 0 });
  const byDay = new Map(out.map(r => [r.date, r]));
  for (const o of orders) {
    const r = byDay.get(dayOf(o));
    if (r && counts(o)) { r.orders++; r.sales += o.total; }
  }
  return out;
}

const inRange = (o: Order, from: DateKey, to: DateKey) => dayOf(o) >= from && dayOf(o) <= to && counts(o);

export function topProducts(orders: Order[], from: DateKey, to: DateKey, n = 5) {
  const m = new Map<string, { productId: string; name: string; qty: number; sales: Cents }>();
  for (const o of orders.filter(x => inRange(x, from, to))) {
    for (const l of o.lines) {
      const r = m.get(l.productId) ?? { productId: l.productId, name: l.name, qty: 0, sales: 0 };
      r.qty += l.qty; r.sales += l.unitPrice * l.qty;
      m.set(l.productId, r);
    }
  }
  return [...m.values()].sort((a, b) => b.qty - a.qty || b.sales - a.sales).slice(0, n);
}

/** Items sold per size, in size order (XS..XXL). */
export function sizeMix(orders: Order[], from: DateKey, to: DateKey): { size: string; qty: number }[] {
  const m = new Map<string, number>();
  for (const o of orders.filter(x => inRange(x, from, to))) for (const l of o.lines) m.set(l.size, (m.get(l.size) ?? 0) + l.qty);
  return [...m].map(([size, qty]) => ({ size, qty })).sort((a, b) => sizeRank(a.size) - sizeRank(b.size));
}

export function paymentMix(orders: Order[], from: DateKey, to: DateKey): { method: PayMethod; orders: number; sales: Cents }[] {
  const m = new Map<PayMethod, { method: PayMethod; orders: number; sales: Cents }>();
  for (const o of orders.filter(x => inRange(x, from, to))) {
    const r = m.get(o.method) ?? { method: o.method, orders: 0, sales: 0 };
    r.orders++; r.sales += o.total;
    m.set(o.method, r);
  }
  return [...m.values()].sort((a, b) => b.sales - a.sales);
}

export function districtMix(orders: Order[], from: DateKey, to: DateKey, n = 6): { district: string; orders: number }[] {
  const m = new Map<string, number>();
  for (const o of orders.filter(x => inRange(x, from, to))) m.set(o.customer.district, (m.get(o.customer.district) ?? 0) + 1);
  return [...m].map(([district, k]) => ({ district, orders: k })).sort((a, b) => b.orders - a.orders).slice(0, n);
}

export interface CustomerSummary {
  phone: string;
  name: string;
  district: string;
  orders: number;
  spent: Cents;
  first: DateKey;
  last: DateKey;
}

/** Customers are built from orders, keyed by mobile number. */
export function customers(orders: Order[]): CustomerSummary[] {
  const m = new Map<string, CustomerSummary>();
  for (const o of [...orders].sort((a, b) => a.placedAt.localeCompare(b.placedAt))) {
    if (!counts(o)) continue;
    const c = m.get(o.customer.phone);
    if (!c) m.set(o.customer.phone, { phone: o.customer.phone, name: o.customer.name, district: o.customer.district, orders: 1, spent: o.total, first: dayOf(o), last: dayOf(o) });
    else { c.orders++; c.spent += o.total; c.last = dayOf(o); c.name = o.customer.name; c.district = o.customer.district; }
  }
  return [...m.values()].sort((a, b) => b.last.localeCompare(a.last) || b.spent - a.spent);
}

/** Share of delivered orders in the range that came back for an exchange or refund. */
export function returnRate(orders: Order[], returns: ReturnRequest[], from: DateKey, to: DateKey): number {
  const delivered = orders.filter(o => o.status === 'delivered' && dayOf(o) >= from && dayOf(o) <= to);
  if (!delivered.length) return 0;
  const ids = new Set(delivered.map(o => o.id));
  const back = new Set(returns.filter(r => ids.has(r.orderId) && r.status !== 'rejected').map(r => r.orderId));
  return Math.round((back.size / delivered.length) * 100);
}
