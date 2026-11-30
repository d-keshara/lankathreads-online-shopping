// Home: New in and Sale rows come from the store, so a product added or put on
// sale in the shop system shows up here straight away.

import { onSale } from '@demo/engine-catalogue';
import { store } from '../data/store.ts';
import { $, boot, cardHtml } from './common.ts';

async function render() {
  const doc = await store.snapshot();
  const live = doc.products.filter(p => p.active);
  const newest = [...live].sort((a, b) => b.addedOn.localeCompare(a.addedOn)).slice(0, 5);
  $('#new-in').innerHTML = newest.map(p => cardHtml(doc, p)).join('');
  const sale = live.filter(onSale);
  $('#sale-block').hidden = !sale.length;
  $('#on-sale').innerHTML = sale.slice(0, 5).map(p => cardHtml(doc, p)).join('');
  const orders = doc.orders.filter(o => o.status === 'delivered').length;
  const districts = new Set(doc.orders.map(o => o.customer.district)).size;
  $('#facts').innerHTML = `<div><b>${live.length}</b><span>styles this season</span></div><div><b>${orders.toLocaleString()}</b><span>parcels delivered in 90 days</span></div><div><b>${districts}</b><span>districts we've sent to</span></div>`;
}

boot();
store.subscribe(render);
render();
