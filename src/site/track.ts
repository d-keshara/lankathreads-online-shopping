// Order tracking: order number + the mobile it was placed with. Shows the
// status steps, courier and tracking number, the full timeline, and what the
// customer can do next: pay an unpaid online order, upload a bank slip, or
// ask for a size exchange within the exchange window.

import type { ShopDoc } from '@demo/data';
import { METHOD_LABEL } from '@demo/data';
import { available, moneyState, returnBlock, sizeRank, STATUS_ORDER, type Order, type ReturnRequest } from '@demo/engine-catalogue';
import { store } from '../data/store.ts';
import { $, boot, esc, img, lkr, param, today } from './common.ts';
import { payOnline } from './gateway.ts';

const STEP_NAME: Record<string, string> = { placed: 'Placed', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered' };
const LOG: Record<string, string> = {
  placed: 'Order placed', paid: 'Payment received', confirmed: 'Confirmed by the shop', packed: 'Packed', shipped: 'Handed to the courier',
  delivered: 'Delivered', cancelled: 'Cancelled', cod_settled: 'Cash received from the courier', return_requested: 'Exchange asked for', return_closed: 'Exchange finished',
};
const RET: Record<ReturnRequest['status'], string> = {
  requested: 'We have your request and reply on WhatsApp within a day.', approved: 'Approved. Hand the parcel to our courier; the new size goes out as soon as it is back.',
  received: 'We have the parcel back.', closed: 'Done: the new size is on its way.', rejected: 'We could not accept this one; we explained why on WhatsApp.',
};
const when = (s: string) => new Date(`${s}:00Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' });

let found: { no: string; phone: string } | null = null;
const ex = { line: '', to: '', reason: 'Too small' };

async function render() {
  if (!found) return;
  const doc = await store.snapshot();
  const o = await store.findOrder(found.no, found.phone);
  if (!o) {
    $('#result').innerHTML = `<div class="tcard"><h2>We couldn't find that order</h2><p class="muted">Check the order number (it starts with LT-) and use the mobile number you ordered with.</p></div>`;
    return;
  }
  $('#result').innerHTML = view(doc, o);
}

function view(doc: ShopDoc, o: Order): string {
  const idx = STATUS_ORDER.indexOf(o.status);
  const at = (s: string) => o.timeline.find(t => t.status === s)?.at;
  const ms = moneyState(o);
  const ret = doc.returns.filter(r => r.orderId === o.id);
  const steps = o.status === 'cancelled'
    ? `<p class="errs" style="margin-top:16px">This order was cancelled on ${when(at('cancelled')!)}.${o.payment === 'refunded' ? ` The ${lkr(o.total)} goes back to your card in 5-7 working days.` : ''}</p>`
    : `<div class="steps">${STATUS_ORDER.map((s, i) => `<div class="${i <= idx ? 'done' : ''}${i === idx ? ' now' : ''}"><i></i>${STEP_NAME[s]}${at(s) ? `<small>${when(at(s)!)}</small>` : ''}</div>`).join('')}</div>`;
  const pay = ms === 'awaiting' || ms === 'failed'
    ? o.method === 'bank'
      ? `<div class="box"><h3>Waiting for your bank transfer</h3><p style="margin:0 0 8px">Transfer <b>${lkr(o.total)}</b> to ${esc(doc.settings.bank.holder)}, ${esc(doc.settings.bank.name)} ${esc(doc.settings.bank.branch)}, account <b>${esc(doc.settings.bank.account)}</b>, reference <b>${o.orderNo}</b>.</p>
         ${o.paymentRef ? `<p class="note-ok" style="margin:0">Slip received (${esc(o.paymentRef.replace('slip: ', ''))}). We'll confirm it shortly.</p>` : `<label class="btn line sm" style="cursor:pointer">Upload the slip<input type="file" accept="image/*,application/pdf" data-slip hidden></label>`}</div>`
      : `<div class="box"><h3>Payment not finished</h3><p style="margin:0 0 10px">Your order is held. Pay ${lkr(o.total)} by ${METHOD_LABEL[o.method]} to send it on its way.</p><button class="btn fill sm" data-pay>Pay ${lkr(o.total)}</button></div>`
    : '';
  const block = returnBlock(o, today(), doc.settings);
  const sizesFor = (variantId: string) => {
    const v = doc.variants.find(x => x.id === variantId)!;
    return doc.variants.filter(x => x.productId === v.productId && x.id !== v.id && available(x) > 0).sort((a, b) => a.colour.localeCompare(b.colour) || sizeRank(a.size) - sizeRank(b.size));
  };
  const exLines = o.lines.filter(l => l.size !== 'Free' || sizesFor(l.variantId).length);
  if (!ex.line && exLines[0]) ex.line = exLines[0].variantId;
  const swaps = ex.line ? sizesFor(ex.line) : [];
  if (!swaps.some(s => s.id === ex.to)) ex.to = swaps[0]?.id ?? '';
  const exchange = ret.length
    ? `<div class="box" id="exchange"><h3>Exchange</h3>${ret.map(r => `<p style="margin:0 0 6px"><b>${esc(r.reason)}</b> · ${RET[r.status]}</p>`).join('')}</div>`
    : !block && exLines.length
      ? `<div class="box" id="exchange"><h3>Need another size?</h3><p style="margin:0 0 8px">Ask by ${exchangeBy(o, doc)}. Unworn, with tags.</p>
          <div class="ex-lines">${exLines.map(l => `<label><input type="radio" name="exline" value="${l.variantId}" ${ex.line === l.variantId ? 'checked' : ''}><img src="${img(doc.products.find(p => p.id === l.productId)?.images[0] ?? '')}" alt=""><span>${esc(l.name)}<br><small class="muted">${esc(l.colour)} · ${esc(l.size)}</small></span></label>`).join('')}</div>
          <p style="margin:10px 0 6px">Swap for</p><div class="dpick">${swaps.map(s => `<button type="button" data-to="${s.id}" class="${s.id === ex.to ? 'on' : ''}">${esc(s.colour)} · ${esc(s.size)}</button>`).join('') || '<span class="muted">No other size in stock right now</span>'}</div>
          <p style="margin:10px 0 6px">Why</p><div class="dpick">${['Too small', 'Too big', 'Different colour'].map(r => `<button type="button" data-reason="${r}" class="${ex.reason === r ? 'on' : ''}">${r}</button>`).join('')}</div>
          <button class="btn fill sm" style="margin-top:12px" data-exchange ${ex.to ? '' : 'disabled'}>Ask for the exchange</button>
          <p class="fine" style="margin-top:8px">Faulty item? Message us on WhatsApp with a photo and we refund it.</p></div>`
      : o.status === 'delivered' ? `<div class="box" id="exchange"><h3>Exchange</h3><p style="margin:0">${esc(block ?? 'This item can\'t be exchanged.')}</p></div>` : '';

  return `<div class="tcard">
    <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:baseline">
      <h2>Order ${o.orderNo}</h2><span class="muted">Placed ${when(o.placedAt)} · ${lkr(o.total)} · ${METHOD_LABEL[o.method]}${ms === 'paid' ? ' · paid' : ms === 'cod_due' ? ' · pay the rider' : ''}</span>
    </div>
    ${steps}
    ${o.trackingNo ? `<p style="margin:6px 0 0">With <b>${esc(o.courier!)}</b>, tracking number <b>${esc(o.trackingNo)}</b>.${o.method === 'cod' && o.status === 'shipped' ? ` Keep <b>${lkr(o.total)}</b> ready for the rider.` : ''}</p>` : ''}
    <div class="t2" style="margin-top:16px">${pay}${exchange}</div>
    <div class="t2" style="margin-top:16px">
      <div class="box"><h3>Items</h3>${o.lines.map(l => `<div class="mini" style="margin-top:8px"><img src="${img(doc.products.find(p => p.id === l.productId)?.images[0] ?? '')}" alt=""><span>${esc(l.name)}<small>${esc(l.colour)} · ${l.size === 'Free' ? 'One size' : esc(l.size)} · × ${l.qty}</small></span><span>${lkr(l.unitPrice * l.qty)}</span></div>`).join('')}
        <dl class="sum" style="margin-top:10px"><dt>Delivery</dt><dd>${o.delivery ? lkr(o.delivery) : 'Free'}</dd>${o.discount ? `<dt>Promo ${esc(o.promoCode ?? '')}</dt><dd>−${lkr(o.discount)}</dd>` : ''}<dt class="tot">Total</dt><dd class="tot">${lkr(o.total)}</dd></dl></div>
      <div class="box"><h3>Delivering to</h3><p style="margin:0">${esc(o.customer.name)}<br>${esc(o.customer.address)}<br>${esc(o.customer.city)}, ${esc(o.customer.district)}<br>${esc(o.customer.phone)}</p>
        <h3 style="margin-top:14px">What happened so far</h3><ul class="tl">${[...o.timeline].reverse().map(t => `<li><b>${when(t.at)}</b>${LOG[t.status] ?? t.status}${t.note ? ` · ${esc(t.note)}` : ''}</li>`).join('')}</ul></div>
    </div>
  </div>`;
}

function exchangeBy(o: Order, doc: ShopDoc) {
  const on = o.timeline.find(t => t.status === 'delivered')!.at.slice(0, 10);
  const d = new Date(`${on}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + doc.settings.exchangeDays);
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

async function current() {
  return found ? store.findOrder(found.no, found.phone) : null;
}

$('#find').addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target as HTMLFormElement);
  found = { no: String(f.get('o') ?? '').trim(), phone: String(f.get('ph') ?? '').trim() };
  history.replaceState(null, '', `?o=${encodeURIComponent(found.no)}&ph=${encodeURIComponent(found.phone)}`);
  render();
});

document.addEventListener('click', async e => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-pay],[data-to],[data-reason],[data-exchange]');
  if (!t) return;
  const o = await current();
  if (!o) return;
  if (t.dataset.to) ex.to = t.dataset.to;
  if (t.dataset.reason) ex.reason = t.dataset.reason;
  if (t.dataset.pay !== undefined) {
    const r = await payOnline(o.total, `Order ${o.orderNo}`, o.method === 'lankaqr' ? 'lankaqr' : 'card');
    if (r.ok) await store.paymentResult(o.id, true, r.ref);
  }
  if (t.dataset.exchange !== undefined && ex.to) {
    try {
      await store.requestReturn({ orderId: o.id, type: 'exchange', reason: ex.reason, lines: [{ variantId: ex.line, qty: 1, swapTo: ex.to }] });
    } catch (err) { alertBox((err as Error).message); }
  }
  render();
});
document.addEventListener('change', async e => {
  const t = e.target as HTMLInputElement;
  if (t.name === 'exline') { ex.line = t.value; ex.to = ''; render(); }
  if (t.dataset.slip !== undefined && t.files?.[0]) {
    const o = await current();
    if (o) await store.attachSlip(o.id, t.files[0].name);
    render();
  }
});

function alertBox(text: string) {
  const p = document.createElement('p');
  p.className = 'errs';
  p.textContent = text;
  document.querySelector('#exchange')?.append(p);
}

boot();
store.subscribe(render);
const o = param('o'); const ph = param('ph');
if (o && ph) {
  (document.querySelector('[name=o]') as HTMLInputElement).value = o;
  (document.querySelector('[name=ph]') as HTMLInputElement).value = ph;
  found = { no: o, phone: ph };
  render();
}
// demo helper: a recent order to try, so the page is never a dead end
store.snapshot().then(doc => {
  const sample = [...doc.orders].reverse().find(x => x.status === 'shipped' && x.method === 'cod');
  if (sample) $('#hint').innerHTML = `Demo: try <button class="link" data-fill="${sample.orderNo}|${esc(sample.customer.phone)}">${sample.orderNo} with ${esc(sample.customer.phone)}</button>.`;
});
document.addEventListener('click', e => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-fill]');
  if (!t) return;
  const [no, phone] = t.dataset.fill!.split('|') as [string, string];
  (document.querySelector('[name=o]') as HTMLInputElement).value = no;
  (document.querySelector('[name=ph]') as HTMLInputElement).value = phone;
  $('#find').dispatchEvent(new Event('submit', { cancelable: true }));
});
