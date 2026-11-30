// Home: New arrivals and the sale note come from the store, so a product added
// or put on sale in the shop system shows up here straight away.

import { onSale, salePercent } from '@demo/engine-catalogue';
import { store } from '../data/store.ts';
import { $, boot, cardHtml, toast } from './common.ts';

async function render() {
  const doc = await store.snapshot();
  const live = doc.products.filter(p => p.active);
  const newest = [...live].sort((a, b) => b.addedOn.localeCompare(a.addedOn)).slice(0, 4);
  $('#new-in').innerHTML = newest.map(p => cardHtml(doc, p)).join('');
  const sale = live.filter(onSale);
  $('#sale-note').textContent = sale.length ? `Up to ${Math.max(...sale.map(salePercent))}% off →` : 'Shop now →';
  const orders = doc.orders.filter(o => o.status === 'delivered').length;
  const districts = new Set(doc.orders.map(o => o.customer.district)).size;
  $('#facts').innerHTML = `<div><b>${live.length}</b><span>styles this season</span></div><div><b>${orders.toLocaleString()}</b><span>parcels in 90 days</span></div><div><b>${districts}</b><span>districts</span></div>`;
}

// demo: nothing is stored or sent
$('#loop').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target as HTMLFormElement;
  const v = (f.elements.namedItem('contact') as HTMLInputElement).value.trim();
  if (!/@|\d{9,}/.test(v.replace(/\s/g, ''))) { toast('Enter an email or a WhatsApp number'); return; }
  f.reset();
  toast("You're on the list (demo: nothing is saved or sent)");
});

boot();
store.subscribe(render);
render();
