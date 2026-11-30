// Product page: photos, colour and size (sold-out sizes can't be picked),
// stock left, delivery to the shopper's district with expected dates, and
// fabric, care and size guide. Stock is live: a sale in another tab updates it.

import type { ShopDoc } from '@demo/data';
import { addDays, weekday } from '@demo/engine-membership';
import { available, productStock, salePercent, unitPrice, zoneFee } from '@demo/engine-catalogue';
import { store } from '../data/store.ts';
import { DISTRICTS } from '../config.ts';
import { $, addToBag, boot, cardHtml, esc, img, lkr, openBag, param, readBag, swatch, today, writeBag } from './common.ts';

const GUIDE: Record<string, { head: string[]; rows: string[][] }> = {
  women: { head: ['Size', 'Bust', 'Waist', 'Hip'], rows: [['XS', '80', '62', '88'], ['S', '85', '67', '93'], ['M', '90', '72', '98'], ['L', '96', '78', '104'], ['XL', '102', '84', '110']] },
  men: { head: ['Size', 'Chest', 'Length', 'Sleeve'], rows: [['S', '100', '72', '22'], ['M', '106', '74', '23'], ['L', '112', '76', '24'], ['XL', '118', '78', '25'], ['XXL', '124', '80', '26']] },
};
const groupOf: Record<string, string> = { dresses: 'women', tops: 'women', sets: 'women', shirts: 'men', tees: 'men', batik: 'batik' };
const groupName: Record<string, string> = { women: 'Women', men: 'Men', batik: 'Batik' };

const slug = param('p') ?? '';
const ui = { colour: '', size: '', photo: 0, tab: 'details', picking: false };

/** The next three working days (no Sundays): "Tue 1 – Thu 3 Dec". */
export function arrival(from = today()): string {
  const days: string[] = [];
  let d = from;
  while (days.length < 3) { d = addDays(d, 1); if (weekday(d) !== 0) days.push(d); }
  const f = (x: string, month: boolean) => new Date(`${x}T00:00:00Z`)
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', ...(month ? { month: 'short' } : {}), timeZone: 'UTC' });
  return `${f(days[0]!, false)} – ${f(days[2]!, true)}`;
}

function render(doc: ShopDoc) {
  const p = doc.products.find(x => x.slug === slug && x.active);
  if (!p) {
    $('#pd').innerHTML = `<div class="empty"><h2>This piece isn't in the shop any more</h2><p>Have a look at what's new instead.</p><a class="btn fill" href="/shop.html?c=new">New in</a></div>`;
    return;
  }
  document.title = `${p.name} · Lanka Threads (demo shop)`;
  const cat = doc.categories.find(c => c.id === p.categoryId)!;
  const group = groupOf[p.categoryId]!;
  $('#crumbs').innerHTML = `<a href="/">Home</a> / <a href="/shop.html?c=${group}">${groupName[group]}</a>`
    + `${group === 'batik' ? '' : ` / <a href="/shop.html?c=${cat.id}">${esc(cat.name)}</a>`} / ${esc(p.name)}`;
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', (a as HTMLElement).dataset.nav === group));

  const all = doc.variants.filter(v => v.productId === p.id);
  const colours = [...new Set(all.map(v => v.colour))];
  const left = (c: string) => all.filter(v => v.colour === c).reduce((t, v) => t + available(v), 0);
  if (!ui.colour) ui.colour = colours.find(c => left(c) > 0) ?? colours[0]!;
  const ps = productStock(p.id, doc.variants, ui.colour);
  const one = ps.sizes.length === 1 && ps.sizes[0]!.size === 'Free';
  if (one) ui.size = 'Free';
  let v = all.find(x => x.colour === ui.colour && x.size === ui.size);
  if (v && available(v) === 0 && !one) { ui.size = ''; v = undefined; }
  const inBag = v ? readBag().lines.find(l => l.variantId === v!.id)?.qty ?? 0 : 0;
  const room = v ? available(v) - inBag : 0;
  const outs = ps.sizes.filter(s => s.available === 0).map(s => s.size);
  const note = v
    ? available(v) === 0 ? 'Sold out'
      : available(v) <= doc.settings.lowStockAt ? `Only ${available(v)} left${v.size === 'Free' ? '' : ` in ${v.size}`}` : ''
    : outs.length ? `${outs.join(', ')} ${outs.length === 1 ? 'is' : 'are'} sold out in ${ui.colour.toLowerCase()}` : '';
  const district = readBag().district ?? '';
  const fee = district ? zoneFee(district, doc.settings) : 0;
  const related = doc.products
    .filter(x => x.active && x.id !== p.id && (group === 'men' ? groupOf[x.categoryId] === 'men' : groupOf[x.categoryId] !== 'men'))
    .sort((a, b) => b.tags.length - a.tags.length || a.id.localeCompare(b.id)).slice(0, 3);
  const guide = GUIDE[group];
  const unit = unitPrice(p);
  const label = !v ? 'Pick a size' : available(v) === 0 ? 'Sold out' : room <= 0 ? 'All we have is in your bag' : `Add to bag · ${lkr(unit)}`;
  const tabs: [string, string][] = [['details', 'Details'], ['care', 'Fabric & care'], ...(guide ? [['guide', 'Size guide'] as [string, string]] : [])];

  const deliveryLine = district
    ? `Delivery to <button class="pick" data-pick>${esc(district)}</button>: <b>${lkr(fee)}</b>, arrives <b>${arrival()}</b>.`
    : 'Delivery in 1-3 working days. <button class="pick" data-pick>Pick your district</button> to see the fee and dates.';
  const tabBody = ui.tab === 'details'
    ? `<p>${esc(p.description)}</p><p>${one ? 'One size: wraps and ties to fit.' : 'Fits true to size with room to move. Between two sizes? Take the smaller one: linen relaxes as you wear it.'}</p>`
    : ui.tab === 'care'
      ? `<p><b>Fabric:</b> ${esc(p.fabric)}</p><p><b>Care:</b> ${esc(p.care)}</p>`
      : `<table class="sg"><tr>${guide!.head.map(h => `<th>${h}</th>`).join('')}</tr>${guide!.rows.filter(r => ps.sizes.some(s => s.size === r[0])).map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table><p class="fine" style="margin-top:6px">Body measurements in cm.</p>`;

  $('#pd').innerHTML = `<div class="pd">
    <div class="thumbs">${p.images.map((src, i) => `<button class="${i === ui.photo ? 'on' : ''}" data-photo="${i}" aria-label="Photo ${i + 1}"><img src="${img(src)}" alt=""></button>`).join('')}</div>
    <img class="main-img" src="${img(p.images[ui.photo] ?? p.images[0]!)}" alt="${esc(p.name)}">
    <div class="info">
      <h1>${esc(p.name)}</h1>
      <div class="price">${unit < p.price ? `<s>${lkr(p.price)}</s> ` : ''}${lkr(unit)}${salePercent(p) ? `<span class="flag-sale">−${salePercent(p)}%</span>` : ''}<small>Tax included</small></div>
      <div class="lbl"><span>Colour: <b>${esc(ui.colour)}</b></span><span>${colours.length} colour${colours.length > 1 ? 's' : ''}</span></div>
      <div class="swatches">${colours.map(c => `<button class="${c === ui.colour ? 'on' : ''}${left(c) === 0 ? ' gone' : ''}" style="background:${swatch(c)}" data-colour="${esc(c)}" aria-label="${esc(c)}${left(c) === 0 ? ', sold out' : ''}" title="${esc(c)}"></button>`).join('')}</div>
      <div class="lbl"><span>Size${one ? ': <b>One size</b>' : ''}</span>${guide ? '<button class="link" data-tab="guide">Size guide</button>' : ''}</div>
      <div class="sizes${one ? ' one' : ''}">${ps.sizes.map(s => `<button class="${s.size === ui.size ? 'on' : ''}" data-size="${s.size}" ${s.available === 0 ? 'disabled' : ''}>${s.size === 'Free' ? 'One size' : s.size}</button>`).join('')}</div>
      <p class="stock-note">${esc(note)}</p>
      <button class="btn fill add" data-add ${v && room <= 0 ? 'disabled' : ''}>${label}</button>
      <div class="deliv">
        <div><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/></svg>
          <span>${deliveryLine} Free over ${lkr(doc.settings.freeOver)}.${ui.picking ? `<span class="dpick">${DISTRICTS.map(d => `<button data-district="${d}" class="${d === district ? 'on' : ''}">${d}</button>`).join('')}</span>` : ''}</span></div>
        <div><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/></svg>
          <span>Pay <b>cash on delivery</b> (up to ${lkr(doc.settings.codLimit)}), or by card, LankaQR or bank transfer.</span></div>
        <div><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 9h13l-3-3M20 15H7l3 3"/></svg>
          <span>Wrong size? <b>Exchange within ${doc.settings.exchangeDays} days</b>, unworn with tags.</span></div>
      </div>
      <div class="tabs">${tabs.map(([k, l]) => `<button class="${ui.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
      <div class="tab-body">${tabBody}</div>
    </div>
    <aside class="side"><h3>${group === 'men' ? 'Wear it with' : 'You may also like'}</h3>${related.map(x => cardHtml(doc, x)).join('')}</aside>
  </div>`;
}

let doc: ShopDoc;
async function load() { doc = await store.snapshot(); render(doc); }

document.addEventListener('click', e => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-photo],[data-colour],[data-size],[data-tab],[data-add],[data-pick],[data-district]');
  if (!t || !t.closest('#pd')) return;
  const d = t.dataset;
  if (d.photo) ui.photo = Number(d.photo);
  if (d.colour) { ui.colour = d.colour; ui.size = ''; }
  if (d.size) ui.size = d.size;
  if (d.tab) ui.tab = d.tab;
  if (d.pick !== undefined) ui.picking = !ui.picking;
  if (d.district) { writeBag({ ...readBag(), district: d.district }); ui.picking = false; }
  if (d.add !== undefined) {
    const p = doc.products.find(x => x.slug === slug)!;
    const v = doc.variants.find(x => x.productId === p.id && x.colour === ui.colour && x.size === ui.size);
    if (!v) {
      document.querySelector('.sizes')?.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], 260);
      return;
    }
    addToBag(v.id);
    openBag();
  }
  render(doc);
});

boot();
store.subscribe(load);
load();
