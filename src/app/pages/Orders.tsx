// Orders: every order by stage, searchable by order number, name, phone or
// town. Each row carries its next step; click a row for the full order.

import { useState } from 'react';
import { Page, Pill, Search } from '@demo/shell';
import { moneyState, type Order, type OrderStatus } from '@demo/engine-catalogue';
import { useModel } from '../model.tsx';
import { dateLabel, lkr, statusLabel, statusTone, timeLabel, when } from '../format.ts';
import { NextStep, PayPill, Thumbs } from '../parts/orders.tsx';

type Tab = 'all' | OrderStatus | 'pay' | 'exchange';
const TABS: [Tab, string][] = [
  ['all', 'All'], ['placed', 'New'], ['confirmed', 'Confirmed'], ['packed', 'Packed'], ['shipped', 'Shipped'],
  ['delivered', 'Delivered'], ['pay', 'Waiting for payment'], ['exchange', 'Exchanges'], ['cancelled', 'Cancelled'],
];

export function Orders({ actor, openOrder, onShip }: { actor: string; openOrder: (id: string) => void; onShip: (o: Order) => void }) {
  const m = useModel();
  const [tab, setTab] = useState<Tab>('all');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(60);
  const withReturn = new Set(m.doc.returns.map(r => r.orderId));
  const test = (o: Order, t: Tab) => t === 'all' ? true : t === 'pay' ? moneyState(o) === 'awaiting' : t === 'exchange' ? withReturn.has(o.id) : o.status === t;
  const s = q.trim().toLowerCase().replace(/\s/g, '');
  const list = m.newest.filter(o => test(o, tab) && (!s || [o.orderNo, o.customer.name, o.customer.phone, o.customer.city, o.customer.district]
    .some(x => x.toLowerCase().replace(/\s/g, '').includes(s))));
  const day = (o: Order) => o.placedAt.slice(0, 10);

  return (
    <Page title="Orders" sub={<span className="muted">{m.doc.orders.length.toLocaleString()} orders in the last 90 days</span>} className="orders">
      <div className="tools">
        <div className="chips">{TABS.map(([t, l]) => {
          const n = m.newest.filter(o => test(o, t)).length;
          return <button key={t} className={`chip${tab === t ? ' on' : ''}`} onClick={() => { setTab(t); setLimit(60); }}>{l}{t !== 'all' && <em className="cnt">{n}</em>}</button>;
        })}</div>
        <span className="sp" />
        <Search value={q} onChange={setQ} placeholder="Order no, name, phone or town" />
      </div>
      <section className="card q grow">
        <div className="q-list">
          <div className="oq h wide"><span /><span>Order</span><span>Customer</span><span>Items</span><span>Total</span><span>Status</span><span>Payment</span><span /></div>
          {list.slice(0, limit).map((o, i) => (
            <div key={o.id}>
              {(i === 0 || day(list[i - 1]!) !== day(o)) && <div className="day-h">{day(o) === m.today ? 'Today' : dateLabel(day(o), true)}</div>}
              <div className="oq wide" onClick={() => openOrder(o.id)}>
                <Thumbs o={o} />
                <span><b>{o.orderNo}</b><small>{timeLabel(o.placedAt.slice(11))}</small></span>
                <span><b>{o.customer.name}</b><small>{o.customer.city}, {o.customer.district}</small></span>
                <span className="ell">{o.lines[0]!.name} · {o.lines[0]!.size}{o.lines.length > 1 && <small>+ {o.lines.length - 1} more</small>}</span>
                <span><b>{lkr(o.total)}</b></span>
                <span><Pill tone={statusTone(o.status)}>{statusLabel[o.status]}</Pill>{withReturn.has(o.id) && <small className="muted"> exchange</small>}</span>
                <span><PayPill o={o} /></span>
                <span className="end"><NextStep o={o} actor={actor} onShip={onShip} /></span>
              </div>
            </div>
          ))}
          {list.length > limit && <button className="link more" onClick={() => setLimit(l => l + 100)}>Show more ({list.length - limit} older)</button>}
          {!list.length && <p className="muted empty-q">No orders match. {q && 'Try a shorter search.'}</p>}
        </div>
      </section>
      <p className="muted small" style={{ margin: 0 }}>Times are Sri Lanka time. Last order {m.newest[0] ? when(m.newest[0].placedAt, m.today) : '-'}.</p>
    </Page>
  );
}
