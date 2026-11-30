// Sample data for the demo, rebuilt every day relative to "today" in Colombo:
// 21 products in about 200 sizes and colours, 90 days of orders (busier at
// weekends and around payday), today's orders arriving through the day, a few
// exchanges and the WhatsApp outbox. Deterministic for a given day.

import { hashString, mulberry32, type ShopDoc } from '@demo/data';
import { addDays, colomboNow, daysBetween, rupees, weekday } from '@demo/engine-membership';
import {
  approveReturn, orderNo, quote, requestReturn,
  type Order, type OrderStatus, type PayMethod, type Product, type ReturnRequest, type TimelineEntry, type Variant,
} from '@demo/engine-catalogue';
import { shopTemplates, type Message } from '@demo/notify';
import { METHOD_LABEL } from '@demo/data';
import { STORE_VERSION, catalogue, categories, shop } from '../config.ts';

const girls = ['Nethmi', 'Sachini', 'Dilani', 'Hiruni', 'Kavindi', 'Tharushi', 'Nadeesha', 'Ishara', 'Fathima', 'Shalini', 'Amaya', 'Sanduni', 'Methmi', 'Piumi', 'Rashmi', 'Anjali', 'Oshadi', 'Yasodha', 'Thilini', 'Nimesha'];
const boys = ['Kasun', 'Ravindu', 'Dilshan', 'Chamath', 'Isuru', 'Nuwan', 'Sahan', 'Pasindu', 'Rizwan', 'Arjun', 'Lahiru', 'Kavindu', 'Tharindu', 'Malith', 'Dinuka'];
const surnames = ['Perera', 'Fernando', 'Silva', 'Jayawardena', 'Wickramasinghe', 'Bandara', 'Rajapaksha', 'Gunawardena', 'Dissanayake', 'Herath', 'Senanayake', 'Ranasinghe', 'Abeysekara', 'Mohamed', 'Kumar', 'Weerasinghe', 'Ekanayake', 'Liyanage'];
const streets = ['Lake Road', 'Temple Road', 'Station Road', 'Galle Road', 'Kandy Road', 'Church Street', 'Hospital Road', 'Park Avenue', 'Flower Road', 'Main Street', 'School Lane', 'Old Road'];

// where online orders come from, roughly
const districtWeights: [string, number, string[]][] = [
  ['Colombo', 26, ['Colombo 05', 'Dehiwala', 'Nugegoda', 'Maharagama', 'Rajagiriya', 'Colombo 07', 'Battaramulla']],
  ['Gampaha', 14, ['Negombo', 'Gampaha', 'Kadawatha', 'Wattala', 'Ja-Ela']],
  ['Kandy', 9, ['Kandy', 'Peradeniya', 'Katugastota']],
  ['Kalutara', 6, ['Panadura', 'Kalutara', 'Horana']],
  ['Galle', 6, ['Galle', 'Hikkaduwa', 'Ambalangoda']],
  ['Kurunegala', 6, ['Kurunegala', 'Kuliyapitiya']],
  ['Anuradhapura', 6, ['Anuradhapura', 'New Town', 'Mihintale']],
  ['Matara', 4, ['Matara', 'Weligama']],
  ['Jaffna', 4, ['Jaffna', 'Nallur']],
  ['Ratnapura', 3, ['Ratnapura', 'Balangoda']],
  ['Badulla', 3, ['Badulla', 'Bandarawela', 'Ella']],
  ['Trincomalee', 3, ['Trincomalee']],
  ['Batticaloa', 2, ['Batticaloa']],
  ['Puttalam', 2, ['Chilaw', 'Puttalam']],
  ['Nuwara Eliya', 2, ['Nuwara Eliya', 'Hatton']],
  ['Polonnaruwa', 2, ['Polonnaruwa']],
  ['Hambantota', 2, ['Tangalle', 'Hambantota']],
];

const pad2 = (n: number) => String(n).padStart(2, '0');
const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '');

/** Stamp plus minutes, across midnight. */
function plus(stamp: string, min: number): string {
  const d = new Date(`${stamp}:00Z`);
  d.setUTCMinutes(d.getUTCMinutes() + min);
  return d.toISOString().slice(0, 16);
}

export function buildSeed(): ShopDoc {
  const now = colomboNow();
  const today = now.date;
  const rand = mulberry32(hashString(`threads:${today}`));
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]!;
  const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const weighted = <T,>(items: [T, number][]) => {
    let r = rand() * items.reduce((t, [, w]) => t + w, 0);
    for (const [x, w] of items) { r -= w; if (r <= 0) return x; }
    return items.at(-1)![0];
  };
  let seq = 0;
  const id = (p: string) => `${p}${(++seq).toString(36)}`;

  // ---------------------------------------------------------------- catalogue
  const products: Product[] = catalogue.map(c => ({
    id: c.id, slug: c.id, name: c.name, categoryId: c.categoryId, description: c.description, fabric: c.fabric, care: c.care,
    price: rupees(c.price), salePrice: c.sale ? rupees(c.sale) : undefined, images: c.images.map(i => `img/p/${i}.webp`),
    tags: c.tags, addedOn: addDays(today, -c.addedDaysAgo), active: true,
  }));
  const sizeWeight: Record<string, number> = { XS: 1, S: 3, M: 5, L: 4, XL: 2, XXL: 1, Free: 4 };
  const variants: Variant[] = catalogue.flatMap(c => c.colours.flatMap(colour => c.sizes.map(size => {
    const r = rand();
    const base = Math.round((sizeWeight[size] ?? 2) * (1.2 + rand() * 1.6));
    const stock = r < 0.07 ? 0 : r < 0.17 ? between(1, 2) : base + between(0, 4);
    return {
      id: `${c.id}-${slug(colour)}-${size.toLowerCase()}`, productId: c.id, size, colour,
      sku: `LT-${c.id.split('-').map(w => w[0]).join('').toUpperCase()}-${colour.slice(0, 3).toUpperCase()}-${size}`,
      stock, reserved: 0,
    };
  })));

  // ---------------------------------------------------------------- customers
  const people = Array.from({ length: 280 }, () => {
    const female = rand() < 0.7; // most online clothing buyers here are women, often buying for men too
    const [district, , towns] = weighted(districtWeights.map(d => [d, d[1]] as [typeof d, number]));
    return {
      name: `${pick(female ? girls : boys)} ${pick(surnames)}`,
      phone: `07${pick(['0', '1', '2', '5', '6', '7', '8'])} ${between(100, 999)} ${between(1000, 9999)}`,
      address: `No. ${between(2, 260)}, ${pick(streets)}`, city: pick(towns), district,
      loyal: rand() < 0.2,
    };
  });

  // ---------------------------------------------------------------- orders
  const rawOrders: Omit<Order, 'orderNo'>[] = [];
  const hourWeights: [number, number][] = [[7, 1], [8, 2], [9, 3], [10, 4], [11, 4], [12, 6], [13, 6], [14, 4], [15, 3], [16, 3], [17, 4], [18, 5], [19, 7], [20, 8], [21, 8], [22, 5], [23, 2]];
  const methods: [PayMethod, number][] = [['cod', 46], ['card', 28], ['lankaqr', 12], ['bank', 14]];
  const sizeOf = (sizes: Variant[]) => weighted(sizes.map(v => [v, sizeWeight[v.size] ?? 1]));

  for (let d = -89; d <= 0; d++) {
    const date = addDays(today, d);
    const dom = Number(date.slice(8));
    const wd = weekday(date);
    const factor = (wd === 0 || wd === 6 ? 1.35 : 1) * (dom >= 25 || dom <= 2 ? 1.25 : 1) * (0.8 + ((d + 89) / 89) * 0.3);
    const count = Math.round((8 + rand() * 6) * factor);
    const times = Array.from({ length: count }, () => `${pad2(weighted(hourWeights))}:${pad2(between(0, 59))}`).sort();
    for (const time of times) {
      if (d === 0 && time > now.time) continue; // today's orders keep arriving through the day
      const at = `${date}T${time}`;
      const who = rand() < 0.3 ? pick(people.filter(p => p.loyal)) : pick(people);
      const live = products.filter(p => p.addedOn <= date);
      const lineCount = weighted([[1, 60], [2, 30], [3, 10]]);
      const cart = Array.from({ length: lineCount }, () => {
        const p = weighted(live.map(x => [x, x.tags.includes('bestseller') ? 3 : x.tags.includes('new') ? 2 : 1] as [Product, number]));
        const colour = pick([...new Set(variants.filter(v => v.productId === p.id).map(v => v.colour))]);
        const v = sizeOf(variants.filter(x => x.productId === p.id && x.colour === colour));
        return { variantId: v.id, qty: rand() < 0.9 ? 1 : 2 };
      });
      const wantsPromo = rand() < 0.08;
      let q = quote(cart, { products, variants }, shop, { today: date, district: who.district, promoCode: wantsPromo ? 'ISLAND10' : undefined });
      if (q.promo && !q.promo.ok) q = quote(cart, { products, variants }, shop, { today: date, district: who.district });
      let method = weighted(methods);
      if (method === 'cod' && !q.codAllowed) method = 'card';
      rawOrders.push({
        id: id('o'), placedAt: at,
        customer: { name: who.name, phone: who.phone, address: who.address, city: who.city, district: who.district },
        lines: q.lines.map(l => ({ variantId: l.variant.id, productId: l.product.id, name: l.product.name, size: l.variant.size, colour: l.variant.colour, qty: l.qty, unitPrice: l.unit, listPrice: l.list })),
        subtotal: q.subtotal, discount: q.discount, promoCode: q.promo?.ok ? q.promo.promo.code : undefined,
        delivery: q.delivery ?? 0, total: q.total, method, payment: 'pending', status: 'placed', timeline: [],
      });
    }
  }
  rawOrders.sort((a, b) => a.placedAt.localeCompare(b.placedAt));

  // walk each order forward to where it would be today
  const orders: Order[] = rawOrders.map((raw, i) => {
    const o: Order = { ...raw, orderNo: orderNo(i + 1) };
    const age = daysBetween(o.placedAt.slice(0, 10), today);
    const tl: TimelineEntry[] = [{ status: 'placed', at: o.placedAt, by: 'Customer' }];
    const step = (status: TimelineEntry['status'], at: string, by = 'Owner') => {
      if (at.slice(0, 10) > today || (at.slice(0, 10) === today && at.slice(11) > now.time)) return false;
      tl.push({ status, at, by });
      return true;
    };
    const dayAt = (n: number, hhmm: string) => `${addDays(o.placedAt.slice(0, 10), n)}T${hhmm}`;
    const online = o.method === 'card' || o.method === 'lankaqr';
    if (online && step('paid', plus(o.placedAt, 2), 'Payment gateway')) { o.payment = 'paid'; o.paidAt = plus(o.placedAt, 2); o.paymentRef = `PH${hashString(o.id) % 10000000}`; }
    if (o.method === 'bank' && age >= 1 && (age >= 2 || rand() < 0.5) && step('paid', dayAt(1, '10:20'))) {
      o.payment = 'paid'; o.paidAt = dayAt(1, '10:20'); o.paymentRef = `slip ${hashString(o.id) % 100000}`;
    }

    let status: OrderStatus = 'placed';
    const cancel = age >= 1 && rand() < 0.04;
    const target: OrderStatus = cancel ? 'cancelled'
      : age >= 5 ? 'delivered' : age >= 3 ? (rand() < 0.5 ? 'delivered' : 'shipped')
      : age === 2 ? (rand() < 0.7 ? 'shipped' : 'packed')
      : age === 1 ? weighted<OrderStatus>([['packed', 5], ['confirmed', 3], ['shipped', 2]])
      : o.placedAt.slice(11) < '11:00' ? 'confirmed' : 'placed';
    const confirmAt = o.placedAt.slice(11) < '17:30' ? plus(o.placedAt, between(25, 140)) : dayAt(1, `08:${pad2(between(30, 59))}`);
    if (target === 'cancelled') {
      if (step('cancelled', plus(o.placedAt, between(60, 600)))) {
        status = 'cancelled';
        if (o.payment === 'paid') o.payment = 'refunded';
      }
    } else {
      const order: OrderStatus[] = ['confirmed', 'packed', 'shipped', 'delivered'];
      const stops = order.slice(0, order.indexOf(target) + 1);
      const stamps: Record<string, string> = {
        confirmed: confirmAt,
        packed: dayAt(1, `${pad2(between(9, 11))}:${pad2(between(0, 59))}`),
        shipped: dayAt(1, `${pad2(between(15, 17))}:${pad2(between(0, 59))}`),
        delivered: dayAt(between(2, 4), `${pad2(between(10, 18))}:${pad2(between(0, 59))}`),
      };
      for (const s of stops) {
        if (s === 'packed' && o.method === 'bank' && o.payment !== 'paid') break; // waits for the slip
        if (!step(s, stamps[s]!)) break;
        status = s;
        if (s === 'shipped') {
          o.courier = hashString(o.id) % 3 ? shop.couriers[0] : shop.couriers[1];
          o.trackingNo = `${o.courier === shop.couriers[0] ? 'IE' : 'QD'}${100000 + (hashString(o.orderNo) % 900000)}`;
        }
        if (s === 'delivered' && o.method === 'cod') { o.payment = 'paid'; o.paidAt = stamps[s]; }
      }
    }
    // couriers pay COD over once a week, for parcels delivered more than 6 days ago
    if (status === 'delivered' && o.method === 'cod' && daysBetween(o.paidAt!.slice(0, 10), today) > 6) {
      const settled = plus(o.paidAt!, 6 * 24 * 60);
      tl.push({ status: 'cod_settled', at: settled, by: 'Owner' });
      o.codSettledAt = settled;
    }
    tl.sort((a, b) => a.at.localeCompare(b.at));
    return { ...o, status, timeline: tl };
  });

  // stock held for orders that have not shipped
  const held = new Map<string, number>();
  for (const o of orders) if (['placed', 'confirmed', 'packed'].includes(o.status)) for (const l of o.lines) held.set(l.variantId, (held.get(l.variantId) ?? 0) + l.qty);
  let vs = variants.map(v => {
    const r = held.get(v.id) ?? 0;
    return { ...v, reserved: r, stock: Math.max(v.stock, r + (v.stock === 0 ? 0 : 1)) };
  });

  // ---------------------------------------------------------------- exchanges
  const returns: ReturnRequest[] = [];
  const recent = orders.filter(o => o.status === 'delivered' && o.lines.some(l => l.size !== 'Free'))
    .filter(o => { const on = o.timeline.find(t => t.status === 'delivered')!.at.slice(0, 10); return daysBetween(on, today) >= 1 && daysBetween(on, today) <= 5; });
  for (const [i, o] of recent.slice(-2).entries()) {
    const line = o.lines.find(l => l.size !== 'Free')!;
    const swap = vs.find(v => v.productId === line.productId && v.colour === line.colour && v.size !== line.size && v.stock - v.reserved > 0);
    if (!swap) continue;
    const at = plus(o.timeline.find(t => t.status === 'delivered')!.at, 3 * 60);
    let r = requestReturn(o, { type: 'exchange', reason: line.size < swap.size ? 'Too small' : 'Too big', lines: [{ variantId: line.variantId, qty: 1, swapTo: swap.id }] },
      returns, vs, shop, { id: `r${i + 1}`, at });
    if (i === 0) { const ok = approveReturn(r, vs); r = ok.ret; vs = ok.variants; }
    returns.push(r);
    o.timeline.push({ status: 'return_requested', at, by: 'Customer', note: r.reason });
  }

  // ---------------------------------------------------------------- WhatsApp outbox (last 10 days)
  const b = shop.brand;
  const messages: Message[] = [];
  const msg = (o: Order, template: Message['template'], at: string, body: string) =>
    messages.push({ id: id('m'), orderId: o.id, channel: 'whatsapp', template, to: o.customer.phone, at, status: 'sent', body });
  for (const o of orders.filter(x => daysBetween(x.placedAt.slice(0, 10), today) <= 10)) {
    msg(o, 'order_placed', plus(o.placedAt, 1), shopTemplates.order_placed(b, { name: o.customer.name, orderNo: o.orderNo, total: o.total, method: METHOD_LABEL[o.method] }));
    for (const t of o.timeline) {
      if (t.status === 'shipped') msg(o, 'order_shipped', plus(t.at, 1), shopTemplates.order_shipped(b, { name: o.customer.name, orderNo: o.orderNo, courier: o.courier!, trackingNo: o.trackingNo!, cod: o.method === 'cod' ? o.total : undefined }));
      if (t.status === 'delivered') msg(o, 'order_delivered', plus(t.at, 5), shopTemplates.order_delivered(b, { name: o.customer.name, orderNo: o.orderNo, days: shop.exchangeDays }));
      if (t.status === 'cancelled') msg(o, 'order_cancelled', plus(t.at, 1), shopTemplates.order_cancelled(b, { name: o.customer.name, orderNo: o.orderNo, refund: o.payment === 'refunded' ? o.total : undefined }));
      if (t.status === 'paid' && o.method === 'bank') msg(o, 'order_paid', plus(t.at, 1), shopTemplates.order_paid(b, { name: o.customer.name, orderNo: o.orderNo, total: o.total }));
    }
  }
  messages.sort((x, y) => y.at.localeCompare(x.at));

  return {
    version: STORE_VERSION, seededOn: today, settings: shop, categories, products, variants: vs, orders, returns,
    stockMoves: [], messages, audit: [], counters: { order: orders.length, ret: returns.length },
  };
}
