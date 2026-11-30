// Exchanges and returns. Policy (Lanka Threads defaults): a size or colour
// exchange within N days of delivery, unworn with tags; money back only for a
// faulty item. Faulty items don't go back on the shelf.

import { daysBetween } from '@demo/engine-membership';
import type { CartLine, DateKey, Order, ReturnLine, ReturnRequest, ReturnType, ShopSettings, Stamp, Variant } from './types.ts';
import { available, reserve, release, restock, ship } from './stock.ts';

export const deliveredOn = (o: Order): DateKey | undefined =>
  o.timeline.find(t => t.status === 'delivered')?.at.slice(0, 10);

/** Why this order can't be exchanged or returned now, or null if it can. */
export function returnBlock(o: Order, today: DateKey, settings: Pick<ShopSettings, 'exchangeDays'>): string | null {
  const on = deliveredOn(o);
  if (o.status !== 'delivered' || !on) return 'Exchanges open once the order is delivered';
  if (daysBetween(on, today) > settings.exchangeDays) return `Exchanges are within ${settings.exchangeDays} days of delivery`;
  return null;
}

export const FAULTY = 'faulty';

export function requestReturn(o: Order, input: { type: ReturnType; reason: string; lines: ReturnLine[] }, earlier: ReturnRequest[],
  variants: Variant[], settings: Pick<ShopSettings, 'exchangeDays'>, ctx: { id: string; at: Stamp }): ReturnRequest {
  const block = returnBlock(o, ctx.at.slice(0, 10), settings);
  if (block) throw new Error(block);
  if (input.type === 'refund' && input.reason !== FAULTY) throw new Error('Money back is for faulty items; other items can be exchanged');
  const lines = input.lines.filter(l => l.qty > 0);
  if (!lines.length) throw new Error('Pick the items to send back');
  const open = earlier.filter(r => r.orderId === o.id && r.status !== 'rejected');
  for (const l of lines) {
    const bought = o.lines.find(x => x.variantId === l.variantId);
    if (!bought) throw new Error('That item is not in this order');
    const already = open.flatMap(r => r.lines).filter(x => x.variantId === l.variantId).reduce((t, x) => t + x.qty, 0);
    if (l.qty + already > bought.qty) throw new Error(`Only ${bought.qty - already} of ${bought.name} can be sent back`);
    if (input.type === 'exchange') {
      const to = variants.find(v => v.id === l.swapTo);
      const from = variants.find(v => v.id === l.variantId);
      if (!to || !from || to.productId !== from.productId) throw new Error('Exchange for another size or colour of the same item');
      if (to.id === from.id) throw new Error('Pick a different size or colour');
      if (available(to) < l.qty) throw new Error(`${to.size} ${to.colour} is sold out`);
    }
  }
  const refund = input.type === 'refund'
    ? lines.reduce((t, l) => t + o.lines.find(x => x.variantId === l.variantId)!.unitPrice * l.qty, 0)
    : undefined;
  return { id: ctx.id, orderId: o.id, requestedAt: ctx.at, type: input.type, reason: input.reason, lines, status: 'requested', refund };
}

const swaps = (r: ReturnRequest): CartLine[] => r.lines.filter(l => l.swapTo).map(l => ({ variantId: l.swapTo!, qty: l.qty }));
const backs = (r: ReturnRequest): CartLine[] => r.lines.map(l => ({ variantId: l.variantId, qty: l.qty }));

/** Approved: the replacement sizes are held so nobody else buys them. */
export function approveReturn(r: ReturnRequest, variants: Variant[]): { ret: ReturnRequest; variants: Variant[] } {
  if (r.status !== 'requested') throw new Error('Already handled');
  const held = reserve(variants, swaps(r));
  if (held.shortages.length) throw new Error('The replacement size has sold out');
  return { ret: { ...r, status: 'approved' }, variants: held.variants };
}

export function rejectReturn(r: ReturnRequest, variants: Variant[]): { ret: ReturnRequest; variants: Variant[] } {
  if (r.status === 'closed' || r.status === 'rejected') throw new Error('Already handled');
  const vs = r.status === 'approved' ? release(variants, swaps(r)) : variants;
  return { ret: { ...r, status: 'rejected' }, variants: vs };
}

/** The parcel came back: good items return to the shelf, replacements go out. */
export function receiveReturn(r: ReturnRequest, variants: Variant[]): { ret: ReturnRequest; variants: Variant[] } {
  if (r.status !== 'approved') throw new Error('Approve the return first');
  let vs = r.reason === FAULTY ? variants : restock(variants, backs(r));
  vs = ship(vs, swaps(r));
  return { ret: { ...r, status: 'closed' }, variants: vs };
}
