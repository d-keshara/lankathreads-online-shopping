// The shop store: every Lanka Threads screen (website and owner system) reads
// and writes through this async interface. `createLocalShopStore` keeps the
// data in the browser for demos; a Supabase adapter can implement the same
// interface for a real shop.

import { colomboNow } from '@demo/engine-membership';
import {
  advance, approveReturn as approveRule, markFailed, markPaid, orderNo, placeOrder as placeRule, receiveReturn as receiveRule,
  rejectReturn as rejectRule, requestReturn as requestRule, restock as restockRule, setCount, settleCod as settleRule,
  type CartLine, type Category, type Customer, type Order, type OrderStatus, type PayMethod, type Product,
  type ReturnLine, type ReturnRequest, type ReturnType, type ShopSettings, type Shortage, type StockMove, type StockReason,
  type Variant,
} from '@demo/engine-catalogue';
import { shopTemplates, type Brand, type Message } from '@demo/notify';
import { createLocalDB, uid, type ChangeEvent, type LocalDoc } from './local.ts';

export interface ShopConfig extends ShopSettings {
  brand: Brand;
  address: string;
  hours: string;
  couriers: string[];
  bank: { name: string; account: string; branch: string; holder: string };
}

export interface ShopAudit {
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface ShopDoc extends LocalDoc {
  settings: ShopConfig;
  categories: Category[];
  products: Product[];
  variants: Variant[];
  orders: Order[];
  returns: ReturnRequest[];
  stockMoves: StockMove[];
  messages: Message[];
  audit: ShopAudit[];
  counters: { order: number; ret: number };
}

export interface PlaceOrderInput {
  cart: CartLine[];
  customer: Customer;
  method: PayMethod;
  promoCode?: string;
  note?: string;
}

export type PlaceOrderResult =
  | { ok: true; order: Order }
  | { ok: false; errors: string[]; shortages: Shortage[] };

export interface ShopStore {
  snapshot(): Promise<ShopDoc>;
  subscribe(fn: (e: ChangeEvent) => void): () => void;
  reset(): Promise<void>;

  /** Checkout. Holds the stock and sends the WhatsApp confirmation; errors come back for the form. */
  placeOrder(input: PlaceOrderInput): Promise<PlaceOrderResult>;
  /** The payment page's answer (card or LankaQR, test mode). */
  paymentResult(orderId: string, ok: boolean, ref?: string): Promise<Order>;
  /** Owner checked a bank slip. */
  confirmBankPayment(orderId: string, ref: string, actor: string): Promise<Order>;
  /** Customer attached a bank slip on the tracking page (demo: file name only). */
  attachSlip(orderId: string, fileName: string): Promise<Order>;
  advanceOrder(orderId: string, to: OrderStatus, opts: { actor: string; courier?: string; trackingNo?: string; note?: string }): Promise<Order>;
  settleCod(orderIds: string[], actor: string): Promise<void>;
  sendBankReminder(orderId: string): Promise<Message>;
  /** Tracking page: the order number and the phone it was placed with must match. */
  findOrder(orderNo: string, phone: string): Promise<Order | null>;

  requestReturn(input: { orderId: string; type: ReturnType; reason: string; lines: ReturnLine[] }): Promise<ReturnRequest>;
  approveReturn(id: string, actor: string): Promise<ReturnRequest>;
  rejectReturn(id: string, actor: string): Promise<ReturnRequest>;
  receiveReturn(id: string, actor: string): Promise<ReturnRequest>;

  restock(variantId: string, qty: number, actor: string): Promise<void>;
  countStock(variantId: string, count: number, actor: string): Promise<void>;
  saveProduct(product: Product, variants: Variant[], actor: string): Promise<Product>;
  updateSettings(patch: Partial<ShopConfig>, actor: string): Promise<void>;
}

export const METHOD_LABEL: Record<PayMethod, string> = {
  cod: 'cash on delivery', card: 'card', lankaqr: 'LankaQR', bank: 'bank transfer',
};

const digits = (p: string) => p.replace(/\D/g, '').replace(/^94/, '0');

export function createLocalShopStore({ key, version, seed }: { key: string; version: number; seed: () => ShopDoc }): ShopStore {
  const today = () => colomboNow().date;
  const db = createLocalDB<ShopDoc>({ key, version, today, seed });
  const draft = (): ShopDoc => structuredClone(db.read());
  const commit = (doc: ShopDoc, event: ChangeEvent) => db.write(doc, event);

  const find = <T extends { id: string }>(list: T[], id: string, what: string): T => {
    const x = list.find(i => i.id === id);
    if (!x) throw new Error(`${what} not found`);
    return x;
  };

  function audit(doc: ShopDoc, actor: string, action: string, detail: string) {
    doc.audit.unshift({ at: colomboNow().stamp, actor, action, detail });
    doc.audit.length = Math.min(doc.audit.length, 300);
  }

  function message(doc: ShopDoc, o: Order, template: Message['template'], body: string): Message {
    const msg: Message = { id: uid('m'), orderId: o.id, channel: 'whatsapp', template, to: o.customer.phone, body, at: colomboNow().stamp, status: 'sent' };
    doc.messages.unshift(msg);
    doc.messages.length = Math.min(doc.messages.length, 800);
    return msg;
  }

  function moves(doc: ShopDoc, lines: { variantId: string; qty: number }[], sign: 1 | -1, reason: StockReason, by: string, ref: string) {
    const at = colomboNow().stamp;
    for (const l of lines) doc.stockMoves.unshift({ variantId: l.variantId, qty: sign * l.qty, reason, at, by, ref });
    doc.stockMoves.length = Math.min(doc.stockMoves.length, 2000);
  }

  const replace = (doc: ShopDoc, o: Order) => { doc.orders[doc.orders.findIndex(x => x.id === o.id)] = o; };

  return {
    async snapshot() { return db.read(); },
    subscribe: fn => db.subscribe(fn),
    async reset() { db.reset(); },

    async placeOrder(input) {
      const doc = draft();
      const now = colomboNow();
      const r = placeRule(input, doc, doc.settings, { id: uid('o'), no: orderNo(doc.counters.order + 1), at: now.stamp, today: now.date });
      if (!r.ok) return r;
      doc.counters.order += 1;
      doc.orders.push(r.order);
      doc.variants = r.variants;
      message(doc, r.order, 'order_placed', shopTemplates.order_placed(doc.settings.brand, {
        name: r.order.customer.name, orderNo: r.order.orderNo, total: r.order.total, method: METHOD_LABEL[r.order.method],
      }));
      commit(doc, { type: 'order', id: r.order.id, orderNo: r.order.orderNo });
      return { ok: true, order: r.order };
    },

    async paymentResult(orderId, ok, ref) {
      const doc = draft();
      const o = find(doc.orders, orderId, 'Order');
      const next = ok ? markPaid(o, colomboNow().stamp, ref ?? uid('PH'), 'Payment gateway') : markFailed(o);
      replace(doc, next);
      if (ok && o.payment !== 'paid') message(doc, next, 'order_paid', shopTemplates.order_paid(doc.settings.brand, { name: o.customer.name, orderNo: o.orderNo, total: o.total }));
      commit(doc, { type: 'payment', id: orderId, ok });
      return next;
    },

    async confirmBankPayment(orderId, ref, actor) {
      const doc = draft();
      const o = find(doc.orders, orderId, 'Order');
      if (o.method !== 'bank') throw new Error('Not a bank transfer order');
      const next = markPaid(o, colomboNow().stamp, ref, actor);
      replace(doc, next);
      message(doc, next, 'order_paid', shopTemplates.order_paid(doc.settings.brand, { name: o.customer.name, orderNo: o.orderNo, total: o.total }));
      audit(doc, actor, 'bank payment', `${o.orderNo} · ${ref}`);
      commit(doc, { type: 'payment', id: orderId, ok: true });
      return next;
    },

    async attachSlip(orderId, fileName) {
      const doc = draft();
      const o = find(doc.orders, orderId, 'Order');
      if (o.method !== 'bank' || o.payment === 'paid') throw new Error('No slip needed for this order');
      const next: Order = { ...o, paymentRef: `slip: ${fileName}` };
      replace(doc, next);
      commit(doc, { type: 'slip', id: orderId });
      return next;
    },

    async advanceOrder(orderId, to, { actor, courier, trackingNo, note }) {
      const doc = draft();
      const o = find(doc.orders, orderId, 'Order');
      const r = advance(o, doc.variants, to, { at: colomboNow().stamp, by: actor, courier, trackingNo, note });
      replace(doc, r.order);
      doc.variants = r.variants;
      const lines = o.lines.map(l => ({ variantId: l.variantId, qty: l.qty }));
      const b = doc.settings.brand;
      if (to === 'shipped') {
        moves(doc, lines, -1, 'sale', actor, o.orderNo);
        message(doc, r.order, 'order_shipped', shopTemplates.order_shipped(b, {
          name: o.customer.name, orderNo: o.orderNo, courier: r.order.courier!, trackingNo: r.order.trackingNo!,
          cod: o.method === 'cod' ? o.total : undefined,
        }));
      }
      if (to === 'delivered') message(doc, r.order, 'order_delivered', shopTemplates.order_delivered(b, { name: o.customer.name, orderNo: o.orderNo, days: doc.settings.exchangeDays }));
      if (to === 'cancelled') {
        message(doc, r.order, 'order_cancelled', shopTemplates.order_cancelled(b, {
          name: o.customer.name, orderNo: o.orderNo, refund: r.order.payment === 'refunded' ? o.total : undefined,
        }));
        audit(doc, actor, 'cancelled', `${o.orderNo}${note ? ` · ${note}` : ''}`);
      }
      commit(doc, { type: 'order-status', id: orderId, status: to });
      return r.order;
    },

    async settleCod(orderIds, actor) {
      const doc = draft();
      doc.orders = settleRule(doc.orders, orderIds, colomboNow().stamp);
      audit(doc, actor, 'COD received', `${orderIds.length} orders`);
      commit(doc, { type: 'cod' });
    },

    async sendBankReminder(orderId) {
      const doc = draft();
      const o = find(doc.orders, orderId, 'Order');
      const msg = message(doc, o, 'bank_reminder', shopTemplates.bank_reminder(doc.settings.brand, { name: o.customer.name, orderNo: o.orderNo, total: o.total }));
      commit(doc, { type: 'message', id: msg.id });
      return msg;
    },

    async findOrder(no, phone) {
      const doc = db.read();
      const o = doc.orders.find(x => x.orderNo.toUpperCase() === no.trim().toUpperCase());
      return o && digits(o.customer.phone) === digits(phone) ? o : null;
    },

    async requestReturn({ orderId, type, reason, lines }) {
      const doc = draft();
      const o = find(doc.orders, orderId, 'Order');
      doc.counters.ret += 1;
      const r = requestRule(o, { type, reason, lines }, doc.returns, doc.variants, doc.settings, { id: `r${doc.counters.ret}`, at: colomboNow().stamp });
      doc.returns.push(r);
      doc.orders = doc.orders.map(x => (x.id === o.id ? { ...x, timeline: [...x.timeline, { status: 'return_requested' as const, at: r.requestedAt, by: 'Customer', note: reason }] } : x));
      commit(doc, { type: 'return', id: r.id });
      return r;
    },

    async approveReturn(id, actor) {
      const doc = draft();
      const r = find(doc.returns, id, 'Return');
      const res = approveRule(r, doc.variants);
      doc.returns[doc.returns.indexOf(r)] = res.ret;
      doc.variants = res.variants;
      const o = find(doc.orders, r.orderId, 'Order');
      const names = r.lines.map(l => {
        const v = doc.variants.find(x => x.id === (l.swapTo ?? l.variantId));
        return `${doc.products.find(p => p.id === v?.productId)?.name ?? ''} ${v?.size ?? ''}`.trim();
      });
      message(doc, o, 'exchange_approved', shopTemplates.exchange_approved(doc.settings.brand, { name: o.customer.name, orderNo: o.orderNo, items: names }));
      audit(doc, actor, 'return approved', `${o.orderNo} · ${r.type}`);
      commit(doc, { type: 'return', id });
      return res.ret;
    },

    async rejectReturn(id, actor) {
      const doc = draft();
      const r = find(doc.returns, id, 'Return');
      const res = rejectRule(r, doc.variants);
      doc.returns[doc.returns.indexOf(r)] = res.ret;
      doc.variants = res.variants;
      audit(doc, actor, 'return rejected', r.orderId);
      commit(doc, { type: 'return', id });
      return res.ret;
    },

    async receiveReturn(id, actor) {
      const doc = draft();
      const r = find(doc.returns, id, 'Return');
      const res = receiveRule(r, doc.variants);
      doc.returns[doc.returns.indexOf(r)] = res.ret;
      doc.variants = res.variants;
      const o = find(doc.orders, r.orderId, 'Order');
      if (r.reason !== 'faulty') moves(doc, r.lines, 1, 'return', actor, o.orderNo);
      moves(doc, r.lines.filter(l => l.swapTo).map(l => ({ variantId: l.swapTo!, qty: l.qty })), -1, 'exchange', actor, o.orderNo);
      doc.orders = doc.orders.map(x => (x.id === o.id ? { ...x, timeline: [...x.timeline, { status: 'return_closed' as const, at: colomboNow().stamp, by: actor }] } : x));
      audit(doc, actor, 'return received', `${o.orderNo} · ${r.type}`);
      commit(doc, { type: 'return', id });
      return res.ret;
    },

    async restock(variantId, qty, actor) {
      if (!Number.isInteger(qty) || qty <= 0) throw new Error('Enter how many arrived');
      const doc = draft();
      find(doc.variants, variantId, 'Size');
      doc.variants = restockRule(doc.variants, [{ variantId, qty }]);
      moves(doc, [{ variantId, qty }], 1, 'restock', actor, 'restock');
      commit(doc, { type: 'stock', id: variantId });
    },

    async countStock(variantId, count, actor) {
      const doc = draft();
      const before = find(doc.variants, variantId, 'Size').stock;
      doc.variants = setCount(doc.variants, variantId, count);
      if (count !== before) moves(doc, [{ variantId, qty: Math.abs(count - before) }], count > before ? 1 : -1, 'adjust', actor, 'count');
      audit(doc, actor, 'stock count', `${variantId}: ${before} to ${count}`);
      commit(doc, { type: 'stock', id: variantId });
    },

    async saveProduct(product, variants, actor) {
      if (!product.name.trim()) throw new Error('Give the item a name');
      if (product.price <= 0) throw new Error('Set a price');
      if (product.salePrice !== undefined && product.salePrice >= product.price) throw new Error('The sale price must be lower than the price');
      if (!variants.length) throw new Error('Add at least one size');
      const doc = draft();
      const id = product.id || uid('pr');
      const p = { ...product, id };
      const i = doc.products.findIndex(x => x.id === id);
      if (i >= 0) doc.products[i] = p; else doc.products.push(p);
      // keep held counts on existing sizes; a size with open orders can't be removed
      const kept = doc.variants.filter(v => v.productId !== id);
      const old = doc.variants.filter(v => v.productId === id);
      for (const v of old) if (v.reserved > 0 && !variants.some(n => n.id === v.id)) throw new Error(`${v.size} ${v.colour} has open orders`);
      doc.variants = [...kept, ...variants.map(v => ({ ...v, id: v.id || uid('v'), productId: id, reserved: old.find(o => o.id === v.id)?.reserved ?? 0 }))];
      audit(doc, actor, i >= 0 ? 'product saved' : 'product added', p.name);
      commit(doc, { type: 'product', id });
      return p;
    },

    async updateSettings(patch, actor) {
      const doc = draft();
      doc.settings = { ...doc.settings, ...patch };
      audit(doc, actor, 'settings changed', Object.keys(patch).join(', '));
      commit(doc, { type: 'settings' });
    },
  };
}
