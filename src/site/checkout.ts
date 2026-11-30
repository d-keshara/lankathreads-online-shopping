// Checkout on one page: contact, delivery address with a district picker
// (sets the delivery fee), payment method and the order summary with a promo
// code. Placing the order holds the stock; card and LankaQR open the test
// payment window. The form remembers what was typed if the page reloads.

import type { ShopDoc } from '@demo/data';
import { METHOD_LABEL } from '@demo/data';
import { methodBlock, type Order, type PayMethod } from '@demo/engine-catalogue';
import { store } from '../data/store.ts';
import { DISTRICTS } from '../config.ts';
import { $, bagQuote, boot, clearBag, esc, img, lkr, readBag, rememberOrder, writeBag } from './common.ts';
import { payOnline } from './gateway.ts';

const DRAFT = 'threads.checkout';
type Draft = { name: string; phone: string; email: string; address: string; city: string; note: string; method: PayMethod; search: string };
const blank: Draft = { name: '', phone: '', email: '', address: '', city: '', note: '', method: 'cod', search: '' };
let draft: Draft = (() => { try { return { ...blank, ...JSON.parse(localStorage.getItem(DRAFT) ?? '{}') }; } catch { return { ...blank }; } })();
const save = () => { try { localStorage.setItem(DRAFT, JSON.stringify(draft)); } catch { /* ignore */ } };
let errors: string[] = [];
let doc: ShopDoc;

const METHODS: [PayMethod, string, string, string][] = [
  ['cod', 'Cash on delivery', 'Pay the rider in cash', '<path d="M3 7h18v10H3z"/><circle cx="12" cy="12" r="2.5"/>'],
  ['card', 'Card', 'Visa or Mastercard, paid now', '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/>'],
  ['lankaqr', 'LankaQR', 'Scan with your banking app', '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h2v2h-2zM18 18h2v2h-2z"/>'],
  ['bank', 'Bank transfer', 'Transfer, then send the slip', '<path d="M3 10 12 4l9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18"/>'],
];

function field(k: keyof Draft, label: string, attrs = '', wide = false) {
  return `<label class="f${wide ? ' wide' : ''}">${label}<input name="${k}" value="${esc(draft[k])}" ${attrs}></label>`;
}

function paintForm() {
  const bag = readBag();
  const q = bagQuote(doc, bag);
  if (!q.lines.length) {
    $('#checkout').innerHTML = `<div class="empty"><h2>Your bag is empty</h2><p>Add something you like, then come back here.</p><a class="btn fill" href="/shop.html?c=new">See what's new</a></div>`;
    return;
  }
  $('#checkout').innerHTML = `<div class="crumbs"><a href="/">Home</a> / Checkout</div>
  <form class="co-grid" id="form" novalidate>
    <div>
      <h1>Checkout</h1><p class="muted" style="margin:0">No account needed. We send updates on WhatsApp.</p>
      <fieldset><legend><span>1</span>Contact</legend><div class="fgrid">
        ${field('name', 'Full name', 'autocomplete="name" placeholder="e.g. Nethmi Perera"')}
        ${field('phone', 'Mobile (WhatsApp)', 'inputmode="tel" autocomplete="tel" placeholder="07X XXX XXXX"')}
        ${field('email', 'Email (optional, for the receipt)', 'type="email" autocomplete="email"', true)}
      </div></fieldset>
      <fieldset><legend><span>2</span>Delivery</legend><div class="fgrid">
        ${field('address', 'House number and street', 'autocomplete="street-address" placeholder="e.g. No. 12, Lake Road"', true)}
        ${field('city', 'Town', 'autocomplete="address-level2" placeholder="e.g. Nugegoda"')}
        <div class="f">District<div class="dist" id="dist"></div></div>
        <label class="f wide">Note for the rider (optional)<input name="note" value="${esc(draft.note)}" placeholder="e.g. Blue gate next to the temple"></label>
      </div></fieldset>
      <fieldset><legend><span>3</span>Payment</legend><div class="methods" id="methods"></div><div id="bank-box"></div></fieldset>
    </div>
    <aside class="co-side" id="side"></aside>
  </form>`;
  paintDistricts();
  paintMethods();
  paintSide();
}

function paintDistricts() {
  const bag = readBag();
  const s = draft.search.trim().toLowerCase();
  const list = DISTRICTS.filter(d => !s || d.toLowerCase().startsWith(s) || d.toLowerCase().includes(s));
  const q = bagQuote(doc, bag);
  $('#dist').innerHTML = `<input name="search" value="${esc(draft.search)}" placeholder="Type to find your district" autocomplete="off" aria-label="Find district">
    <div class="dpick">${list.map(d => `<button type="button" data-district="${d}" class="${d === bag.district ? 'on' : ''}">${d}</button>`).join('') || '<span class="muted">No district with that name</span>'}</div>
    <p class="fee">${bag.district ? `<b>${esc(bag.district)}</b>: delivery ${q.freeDelivery ? 'free on this order' : lkr(q.delivery ?? 0)}, 1-3 working days` : 'Pick your district to see the delivery fee.'}</p>`;
}

function paintMethods() {
  const q = bagQuote(doc);
  if (draft.method === 'cod' && methodBlock('cod', q, doc.settings)) draft.method = 'card';
  $('#methods').innerHTML = METHODS.map(([m, t, s, icon]) => {
    const block = methodBlock(m, q, doc.settings);
    return `<label class="method"><input type="radio" name="method" value="${m}" ${draft.method === m ? 'checked' : ''} ${block ? 'disabled' : ''}>
      <span class="ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">${icon}</svg></span>
      <span><b>${t}</b><small>${block ?? s}</small></span></label>`;
  }).join('');
  const b = doc.settings.bank;
  $('#bank-box').innerHTML = draft.method === 'bank'
    ? `<div class="bank-box">Transfer the total to <b>${esc(b.holder)}</b>, ${esc(b.name)} ${esc(b.branch)}, account <b>${esc(b.account)}</b>, with your order number as the reference. Then send the slip on WhatsApp or upload it on the tracking page. We pack it once the money is in.</div>`
    : '';
}

function paintSide() {
  const bag = readBag();
  const q = bagQuote(doc, bag);
  const promo = q.promo;
  $('#side').innerHTML = `<h2>Your order</h2>
    ${q.lines.map(l => `<div class="mini"><img src="${img(l.product.images[0]!)}" alt=""><span>${esc(l.product.name)}<small>${esc(l.variant.colour)} · ${l.variant.size === 'Free' ? 'One size' : esc(l.variant.size)} · × ${l.qty}</small></span><span>${lkr(l.total)}</span></div>`).join('')}
    <div class="promo"><input name="promo" placeholder="Promo code" value="${esc(bag.promo ?? '')}" aria-label="Promo code"><button type="button" class="btn line sm" data-promo>Apply</button></div>
    ${promo ? `<p class="promo-note ${promo.ok ? 'ok' : 'bad'}">${promo.ok ? `${esc(promo.promo.code)}: ${promo.promo.percent}% off full-price items` : esc(promo.reason)}</p>` : '<p class="promo-note muted">Try ISLAND10: 10% off full-price items over LKR 8,000.</p>'}
    <dl class="sum">
      <dt>Items (${q.count})</dt><dd>${lkr(q.subtotal)}</dd>
      ${q.saleSaving ? `<dt class="save">Sale saving</dt><dd class="save">−${lkr(q.saleSaving)}</dd>` : ''}
      ${q.discount ? `<dt class="save">Promo code</dt><dd class="save">−${lkr(q.discount)}</dd>` : ''}
      <dt>Delivery</dt><dd>${q.freeDelivery ? 'Free' : q.delivery === null ? 'Pick district' : lkr(q.delivery)}</dd>
      <dt class="tot">Total</dt><dd class="tot">${lkr(q.total)}</dd>
    </dl>
    ${errors.length ? `<ul class="errs">${errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    <button class="btn fill wide" type="submit" data-place>${draft.method === 'card' || draft.method === 'lankaqr' ? `Pay ${lkr(q.total)}` : `Place order · ${lkr(q.total)}`}</button>
    <p class="fine">By placing the order you agree to our delivery and exchange terms. Demo shop: nothing is charged or sent.</p>`;
}

function done(order: Order, paid: boolean | null) {
  const msg = doc.messages.find(m => m.orderId === order.id);
  const online = order.method === 'card' || order.method === 'lankaqr';
  const head = online && !paid ? 'Order saved, payment not finished' : 'Thank you, your order is in';
  const line = online && !paid
    ? `Order <b>${order.orderNo}</b> is held for you. Finish the payment from the tracking page, or choose another way to pay there.`
    : order.method === 'bank'
      ? `Order <b>${order.orderNo}</b> is reserved. Transfer <b>${lkr(order.total)}</b> with the order number as reference and send the slip; we pack it once the money is in.`
      : `Order <b>${order.orderNo}</b> · ${lkr(order.total)} · ${METHOD_LABEL[order.method]}. We pack it within one working day and send the tracking number on WhatsApp.`;
  const track = `/track.html?o=${order.orderNo}&ph=${encodeURIComponent(order.customer.phone)}`;
  $('#checkout').innerHTML = `<section class="done">
    <span class="tick"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>
    <h1>${head}</h1><p>${line}</p>
    ${msg ? `<div class="wa"><small>WhatsApp to <b>${esc(order.customer.phone)}</b> · demo preview, not sent</small><p>${esc(msg.body)}</p></div>` : ''}
    <div class="vbtns"><a class="btn fill" href="${track}">Track this order</a><a class="btn line" href="/app/#/orders/${order.id}" target="_blank" rel="noopener">See it in the shop system</a><a class="btn line" href="/shop.html?c=new">Keep shopping</a></div>
    <p class="fine" style="margin-top:16px">Demo: the shop system opens in a new tab with your order at the top of today's list, and a "New order received" alert.</p>
  </section>`;
  window.scrollTo({ top: 0 });
}

async function place() {
  const bag = readBag();
  const r = await store.placeOrder({
    cart: bag.lines, promoCode: bag.promo, method: draft.method, note: draft.note,
    customer: { name: draft.name, phone: draft.phone, email: draft.email || undefined, address: draft.address, city: draft.city, district: bag.district ?? '' },
  });
  doc = await store.snapshot();
  if (!r.ok) {
    errors = r.errors;
    // sizes that sold out meanwhile come out of the bag, so the shopper sees what's left
    if (r.shortages.length) writeBag({ ...bag, lines: bag.lines.filter(l => !r.shortages.some(s => s.variantId === l.variantId && s.available === 0)) });
    paintMethods(); paintSide();
    return;
  }
  errors = [];
  clearBag();
  rememberOrder(r.order.orderNo, r.order.customer.phone);
  try { localStorage.removeItem(DRAFT); } catch { /* ignore */ }
  try { localStorage.setItem('threads.staff', JSON.stringify({ role: 'owner', name: 'Dilini' })); } catch { /* ignore */ }
  if (r.order.method === 'card' || r.order.method === 'lankaqr') {
    const res = await payOnline(r.order.total, `Order ${r.order.orderNo}`, r.order.method);
    await store.paymentResult(r.order.id, res.ok, res.ref);
    doc = await store.snapshot();
    done(r.order, res.ok);
  } else done(r.order, null);
}

document.addEventListener('input', e => {
  const t = e.target as HTMLInputElement;
  if (!t.closest('#form') || !t.name) return;
  if (t.name === 'promo') return;
  if (t.name in draft) (draft as Record<string, string>)[t.name] = t.value;
  save();
  if (t.name === 'search') {
    paintDistricts();
    const s = document.querySelector<HTMLInputElement>('#dist input')!;
    s.focus(); s.setSelectionRange(s.value.length, s.value.length);
  }
});
document.addEventListener('change', e => {
  const t = e.target as HTMLInputElement;
  if (t.name === 'method') { draft.method = t.value as PayMethod; save(); paintMethods(); paintSide(); }
});
document.addEventListener('click', e => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-district],[data-promo]');
  if (!t) return;
  if (t.dataset.district) { writeBag({ ...readBag(), district: t.dataset.district }); draft.search = ''; save(); paintDistricts(); paintMethods(); paintSide(); }
  if (t.dataset.promo !== undefined) { writeBag({ ...readBag(), promo: document.querySelector<HTMLInputElement>('[name=promo]')!.value.trim() || undefined }); paintSide(); }
});
document.addEventListener('submit', e => {
  if ((e.target as HTMLElement).id !== 'form') return;
  e.preventDefault();
  const btn = document.querySelector<HTMLButtonElement>('[data-place]');
  if (btn) btn.disabled = true;
  place().finally(() => { if (btn) btn.disabled = false; });
});

boot();
store.snapshot().then(d => { doc = d; paintForm(); });
// another tab changed stock or prices: refresh the summary, keep what was typed
store.subscribe(async () => { doc = await store.snapshot(); if (document.querySelector('#side')) { paintMethods(); paintSide(); } });
