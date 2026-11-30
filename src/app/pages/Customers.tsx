// Customers, built from orders (keyed by mobile number): who buys again,
// how much they spent, where they are. Click one for their orders.

import { useState } from 'react';
import { Avatar, Drawer, Icon, Page, Pill, Search, initialsOf } from '@demo/shell';
import { useModel } from '../model.tsx';
import { dateLabel, lkr, statusLabel, statusTone } from '../format.ts';

const colors = ['#2B3A67', '#B5653F', '#3E7A4F', '#6A4E9C', '#2A8597', '#A0761C', '#AD4670', '#55599F'];
const colorOf = (s: string) => colors[[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % colors.length]!;

export function Customers({ openOrder }: { openOrder: (id: string) => void }) {
  const m = useModel();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'last' | 'spent' | 'orders'>('last');
  const [open, setOpen] = useState<string | null>(null);
  const s = q.trim().toLowerCase().replace(/\s/g, '');
  const list = m.customers.filter(c => !s || [c.name, c.phone, c.district].some(x => x.toLowerCase().replace(/\s/g, '').includes(s)))
    .sort((a, b) => sort === 'spent' ? b.spent - a.spent : sort === 'orders' ? b.orders - a.orders : b.last.localeCompare(a.last));
  const repeat = m.customers.filter(c => c.orders > 1).length;
  const c = open ? m.customers.find(x => x.phone === open) : null;
  const theirs = c ? m.newest.filter(o => o.customer.phone === c.phone) : [];

  return (
    <Page title="Customers" sub={<span className="muted">{m.customers.length} people ordered in 90 days · {Math.round((repeat / Math.max(1, m.customers.length)) * 100)}% came back</span>} className="customers">
      <div className="tools">
        <div className="chips">{([['last', 'Latest order'], ['spent', 'Spent most'], ['orders', 'Most orders']] as const).map(([k, l]) => <button key={k} className={`chip${sort === k ? ' on' : ''}`} onClick={() => setSort(k)}>{l}</button>)}</div>
        <span className="sp" />
        <Search value={q} onChange={setQ} placeholder="Name, phone or district" />
      </div>
      <section className="card grow">
        <div className="cu h"><span>Customer</span><span>Mobile</span><span>District</span><span>Orders</span><span>Spent</span><span>Last order</span></div>
        <div className="cu-list">
          {list.slice(0, 200).map(x => (
            <div key={x.phone} className="cu" onClick={() => setOpen(x.phone)}>
              <span className="who"><Avatar initials={initialsOf(x.name)} color={colorOf(x.phone)} size={28} /><b>{x.name}</b>{x.orders >= 4 && <Pill tone="info">Regular</Pill>}</span>
              <span>{x.phone}</span><span>{x.district}</span><span>{x.orders}</span><span><b>{lkr(x.spent)}</b></span><span>{dateLabel(x.last)}</span>
            </div>
          ))}
        </div>
      </section>
      {c && (
        <Drawer onClose={() => setOpen(null)}>
          <div className="od">
            <header className="od-h"><div><h2>{c.name}</h2><p className="muted">{c.phone} · {c.district} · customer since {dateLabel(c.first, true)}</p></div></header>
            <div className="od-act"><a className="btn line" href={`https://wa.me/94${c.phone.replace(/\D/g, '').slice(1)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={16} />WhatsApp</a></div>
            <div className="cu-kpis"><div><b>{c.orders}</b><small>orders</small></div><div><b>{lkr(c.spent)}</b><small>spent</small></div><div><b>{lkr(Math.round(c.spent / c.orders))}</b><small>per order</small></div></div>
            <section className="od-sec"><h3>Orders</h3>
              {theirs.map(o => (
                <div key={o.id} className="od-line click" onClick={() => { setOpen(null); openOrder(o.id); }}>
                  <img src={m.thumb(o.lines[0]!.productId)} alt="" />
                  <span><b>{o.orderNo}</b><small>{dateLabel(o.placedAt)} · {o.lines.map(l => `${l.name} ${l.size}`).join(', ')}</small></span>
                  <span className="end"><Pill tone={statusTone(o.status)}>{statusLabel[o.status]}</Pill><b>{lkr(o.total)}</b></span>
                </div>
              ))}
            </section>
          </div>
        </Drawer>
      )}
    </Page>
  );
}
