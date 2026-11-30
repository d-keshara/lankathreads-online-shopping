// Shared by every shop page: helpers, the bag (kept in this browser), the
// slide-in bag drawer, the phone menu and small toasts. The bag only stores
// size ids and quantities; names, prices and stock always come from the store.

import type { ShopDoc } from '@demo/data';
import { colomboNow, formatLKR } from '@demo/engine-membership';
import { available, productStock, quote, salePercent, unitPrice, type CartLine, type Product, type Quote } from '@demo/engine-catalogue';
import { store } from '../data/store.ts';
import { COLOURS } from '../config.ts';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;
export const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const lkr = (c: number) => formatLKR(c);
export const swatch = (colour: string) => COLOURS[colour] ?? '#ccc';
export const img = (path: string) => `/${path}`;
export const param = (k: string) => new URLSearchParams(location.search).get(k);
export const today = () => colomboNow().date;

/* ------------------------------------------------------------ bag storage */

const BAG = 'threads.bag';
export interface Bag { lines: CartLine[]; promo?: string; district?: string }

export function readBag(): Bag {
  try { return JSON.parse(localStorage.getItem(BAG) ?? '') as Bag; } catch { return { lines: [] }; }
}
export function writeBag(b: Bag) {
  try { localStorage.setItem(BAG, JSON.stringify(b)); } catch { /* private mode */ }
  paintBag();
}
export function addToBag(variantId: string, qty = 1) {
  const b = readBag();
  const l = b.lines.find(x => x.variantId === variantId);
  if (l) l.qty += qty; else b.lines.push({ variantId, qty });
  writeBag(b);
  const btn = document.querySelector('[data-bag]');
  btn?.classList.remove('bump'); void (btn as HTMLElement | null)?.offsetWidth; btn?.classList.add('bump');
}
export const clearBag = () => writeBag({ lines: [] });

export const bagQuote = (doc: ShopDoc, b = readBag()): Quote =>
  quote(b.lines, doc, doc.settings, { today: today(), promoCode: b.promo, district: b.district });

/* ------------------------------------------------------------ product bits */

export function priceHtml(p: Product) {
  const u = unitPrice(p);
  return u < p.price ? `<span class="price sale"><s>${lkr(p.price)}</s>${lkr(u)}</span>` : `<span class="price">${lkr(p.price)}</span>`;
}

export function cardHtml(doc: ShopDoc, p: Product) {
  const ps = productStock(p.id, doc.variants);
  const flag = ps.soldOut ? '<span class="flag out">Sold out</span>'
    : salePercent(p) ? `<span class="flag sale">−${salePercent(p)}%</span>`
    : p.tags.includes('new') ? '<span class="flag">New</span>' : '';
  const second = p.images[1] ? `<img src="${img(p.images[1])}" alt="" loading="lazy">` : '';
  const dots = ps.colours.length > 1 || ps.colours[0] !== 'Free'
    ? `<div class="dots">${ps.colours.map(c => `<i style="background:${swatch(c)}" title="${esc(c)}"></i>`).join('')}</div>` : '';
  const one = doc.variants.filter(v => v.productId === p.id).every(v => v.size === 'Free');
  return `<a class="pcard" href="/product.html?p=${p.slug}">
    <div class="ph"><img src="${img(p.images[0]!)}" alt="${esc(p.name)}" loading="lazy">${second}${flag}</div>
    <div class="meta"><b>${esc(p.name)}</b>${priceHtml(p)}</div>${dots}
    ${one ? '<div class="tag">One size</div>' : ''}</a>`;
}

/* ------------------------------------------------------------ toast */

export function toast(text: string) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

/* ------------------------------------------------------------ bag drawer */

let lastDoc: ShopDoc | null = null;

export function openBag() {
  $('#bag').hidden = false;
  document.body.style.overflow = 'hidden';
  paintBag();
}
function closeBag() {
  $('#bag').hidden = true;
  document.body.style.overflow = '';
}

async function paintBag() {
  const doc = lastDoc ?? (lastDoc = await store.snapshot());
  const b = readBag();
  const q = bagQuote(doc, b);
  const count = $('#bag-count');
  count.hidden = q.count === 0;
  count.textContent = String(q.count);
  const body = $('#bag-body');
  if (!q.lines.length) {
    body.innerHTML = `<div class="bag-empty"><h3>Your bag is empty</h3><p>Linen and cotton for island days.</p><a class="btn fill" href="/shop.html?c=new">See what's new</a></div>`;
    return;
  }
  const pct = Math.min(100, Math.round(((q.subtotal - q.discount) / doc.settings.freeOver) * 100));
  body.innerHTML = `<div class="bag-lines">${q.lines.map(l => {
    const left = available(l.variant);
    return `<div class="bl">
      <a href="/product.html?p=${l.product.slug}"><img src="${img(l.product.images[0]!)}" alt=""></a>
      <div><b>${esc(l.product.name)}</b><small>${esc(l.variant.colour)} · ${esc(l.variant.size)}</small>
        <span class="qty"><button data-dec="${l.variant.id}" aria-label="One less">−</button><span>${l.qty}</span><button data-inc="${l.variant.id}" aria-label="One more" ${l.qty >= left ? 'disabled' : ''}>+</button></span>
        ${l.qty > left ? `<small class="warn">Only ${left} left in this size</small>` : ''}
        <button class="rm" data-rm="${l.variant.id}">Remove</button></div>
      <div class="end">${l.unit < l.list ? `<s class="muted">${lkr(l.list * l.qty)}</s><br>` : ''}${lkr(l.total)}</div>
    </div>`;
  }).join('')}</div>
  <div class="bag-foot">
    <div class="free-bar">${q.freeDelivery ? '<b>Free delivery</b> on this order' : `<b>${lkr(q.freeDeliveryGap)}</b> more for free delivery`}<i><em style="width:${pct}%"></em></i></div>
    <dl class="sum">
      <dt>Items (${q.count})</dt><dd>${lkr(q.subtotal)}</dd>
      ${q.saleSaving ? `<dt class="save">Sale saving</dt><dd class="save">−${lkr(q.saleSaving)}</dd>` : ''}
      ${q.discount ? `<dt class="save">Code ${esc(b.promo!.toUpperCase())}</dt><dd class="save">−${lkr(q.discount)}</dd>` : ''}
      <dt>Delivery</dt><dd>${q.freeDelivery ? 'Free' : 'From LKR 350'}</dd>
    </dl>
    <a class="btn fill wide" href="/checkout.html">Checkout · ${lkr(q.subtotal - q.discount)}</a>
    <p class="fine">Cash on delivery, card, LankaQR or bank transfer. Size exchange within ${doc.settings.exchangeDays} days.</p>
  </div>`;
}

function onBagClick(e: Event) {
  const t = e.target as HTMLElement;
  if (t.closest('[data-close]')) return closeBag();
  const b = readBag();
  const id = (t.closest('[data-inc],[data-dec],[data-rm]') as HTMLElement | null)?.dataset;
  if (!id) return;
  const vid = id.inc ?? id.dec ?? id.rm!;
  const l = b.lines.find(x => x.variantId === vid);
  if (!l) return;
  if (id.inc) l.qty += 1;
  if (id.dec) l.qty -= 1;
  if (id.rm || l.qty <= 0) b.lines = b.lines.filter(x => x.variantId !== vid);
  writeBag(b);
}

/* ------------------------------------------------------------ your orders (no account needed) */

// Orders placed in this browser are remembered by number and mobile, so the
// shopper can come back to them without signing up.
const MINE = 'threads.mine';
type Mine = { no: string; phone: string };
export function rememberOrder(no: string, phone: string) {
  try {
    const list: Mine[] = JSON.parse(localStorage.getItem(MINE) ?? '[]');
    localStorage.setItem(MINE, JSON.stringify([{ no, phone }, ...list.filter(x => x.no !== no)].slice(0, 10)));
  } catch { /* private mode */ }
}
function readMine(): Mine[] {
  try { return JSON.parse(localStorage.getItem(MINE) ?? '[]'); } catch { return []; }
}

const STEP: Record<string, string> = { placed: 'Placed', confirmed: 'Confirmed', packed: 'Packed', shipped: 'On the way', delivered: 'Delivered', cancelled: 'Cancelled' };

export async function openAccount() {
  $('#menu').classList.remove('open');
  $('#acct').hidden = false;
  document.body.style.overflow = 'hidden';
  const mine = (await Promise.all(readMine().map(async m => ({ m, o: await store.findOrder(m.no, m.phone) })))).filter(x => x.o);
  const doc = lastDoc ?? (lastDoc = await store.snapshot());
  const orders = mine.length
    ? `<div class="acct-orders">${mine.map(({ m, o }) => `<a class="acct-order" href="/track.html?o=${o!.orderNo}&ph=${encodeURIComponent(m.phone)}">
        <img src="${img(doc.products.find(p => p.id === o!.lines[0]!.productId)?.images[0] ?? '')}" alt="">
        <span><b>${o!.orderNo}</b><small>${o!.lines.length} item${o!.lines.length > 1 ? 's' : ''} · ${lkr(o!.total)}</small></span>
        <em class="st-${o!.status}">${STEP[o!.status]}</em></a>`).join('')}</div>`
    : `<p class="acct-empty">No orders from this phone yet. No account needed: we remember your orders here and send updates on WhatsApp.</p>`;
  $('#acct-body').innerHTML = `${orders}
    <nav class="acct-links">
      <a href="/track.html"><span><b>Track an order</b><small>Order number and your mobile</small></span>›</a>
      <a href="/track.html#exchange"><span><b>Size exchange</b><small>Within ${doc.settings.exchangeDays} days of delivery</small></span>›</a>
      <a href="/#delivery"><span><b>Delivery and payment</b><small>Fees, cash on delivery, bank transfer</small></span>›</a>
      <a href="https://wa.me/94700000000"><span><b>WhatsApp us</b><small>070 000 0000 · Mon-Sat, 9 am - 6 pm</small></span>›</a>
    </nav>
    <div class="acct-owner"><span><b>Shop owner?</b><small>Orders, stock and sales on your phone</small></span><a class="btn fill sm" href="/app/">Open the shop system</a></div>`;
}
function closeAccount() {
  $('#acct').hidden = true;
  document.body.style.overflow = '';
}

/* ------------------------------------------------------------ boot */

export function boot(navKey?: string) {
  document.querySelector('[data-bag]')?.addEventListener('click', openBag);
  document.querySelector('#bag')?.addEventListener('click', onBagClick);
  document.querySelectorAll('[data-account]').forEach(b => b.addEventListener('click', openAccount));
  document.querySelector('#acct')?.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-close]')) closeAccount(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeBag(); closeAccount(); } });
  document.querySelector('[data-menu]')?.addEventListener('click', () => $('#menu').classList.toggle('open'));
  if (navKey) document.querySelector(`[data-nav="${navKey}"]`)?.classList.add('on');
  // other tabs (a sale, a restock, an order) keep the bag honest
  store.subscribe(async () => { lastDoc = await store.snapshot(); paintBag(); });
  window.addEventListener('storage', e => { if (e.key === BAG) paintBag(); });
  paintBag();
}
