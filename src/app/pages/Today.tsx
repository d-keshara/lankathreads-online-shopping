// Today: the newest order alert, the work queue for the day and what needs
// attention (low stock, courier cash). The packer sees the same page without
// money.

import { useState } from 'react';
import { Button, Icon, Page, useToast } from '@demo/shell';
import { addDays, weekday } from '@demo/engine-membership';
import { available, moneyState, salesByDay, type Order } from '@demo/engine-catalogue';
import { store } from '../../data/store.ts';
import { useModel } from '../model.tsx';
import { ago, dateLabel, lkr, lkrShort, longDate, timeLabel } from '../format.ts';
import { NextStep, PayPill, SettleDialog, Thumbs } from '../parts/orders.tsx';

type Tab = 'confirm' | 'pack' | 'ship' | 'pay';

export function Today({ owner, actor, latest, openOrder, onShip, go }: {
  owner: boolean; actor: string; latest: string | null; openOrder: (id: string) => void; onShip: (o: Order) => void; go: (p: string) => void;
}) {
  const m = useModel();
  const toast = useToast();
  const k = m.kpis;
  const [tab, setTab] = useState<Tab>(k.toConfirm ? 'confirm' : 'pack');
  const [settle, setSettle] = useState(false);
  const live = m.newest.filter(o => o.status !== 'cancelled');
  const queues: Record<Tab, Order[]> = {
    confirm: live.filter(o => o.status === 'placed'),
    pack: live.filter(o => o.status === 'confirmed' && (o.method === 'cod' || o.payment === 'paid')),
    ship: live.filter(o => o.status === 'packed'),
    pay: live.filter(o => moneyState(o) === 'awaiting'),
  };
  const list = queues[tab];
  const fresh = (latest && m.orderById.get(latest)) || m.newest.find(o => o.placedAt.startsWith(m.today));
  const lastWeek = m.doc.orders.filter(o => o.placedAt.startsWith(addDays(m.today, -7)) && o.placedAt.slice(11) <= m.time && o.status !== 'cancelled').length;
  const days = salesByDay(m.doc.orders, addDays(m.today, -13), m.today);
  const top = Math.max(1, ...days.map(d => d.sales));
  const total14 = days.reduce((t, d) => t + d.sales, 0);
  const orders14 = days.reduce((t, d) => t + d.orders, 0);
  const courierCount = m.doc.orders.filter(o => moneyState(o) === 'with_courier').length;
  const freshLine = (o: Order) => o.method === 'cod' ? 'Cash on delivery' : o.payment === 'paid' ? 'Paid online' : o.method === 'bank' ? 'Bank transfer, waiting for slip' : 'Payment not finished';

  return (
    <Page title="Today" sub={<span className="muted">{longDate(m.today)} · {timeLabel(m.time)}</span>} className="today"
      actions={fresh && (
        <div className={`live${fresh.id === latest ? ' new' : ''}`} onClick={() => openOrder(fresh.id)} role="button">
          <span className="ok"><Icon name="check" size={15} /></span>
          <span><b>{fresh.id === latest ? 'New order received' : 'Latest order'} · {fresh.orderNo}</b>
            <small>{freshLine(fresh)}, delivery {fresh.placedAt.slice(11) < '15:00' ? 'tomorrow' : 'in 1-2 days'} · {fresh.customer.name.split(' ')[0]}, {fresh.customer.city}{owner ? ` · ${lkr(fresh.total)}` : ''} · {ago(fresh.placedAt, m.now)}</small></span>
          <Button kind="fill" className="sm">Open</Button>
        </div>
      )}>
      <div className="kpis5">
        <div className="kpi click" onClick={() => go('/orders')}><span>Orders today</span><b>{k.orders}{owner && ` · ${lkr(k.sales)}`}</b><small>{k.orders - lastWeek >= 0 ? `${k.orders - lastWeek} more` : `${lastWeek - k.orders} fewer`} than last {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday(m.today)]} by now</small></div>
        <div className={`kpi click${k.toConfirm ? ' hot' : ''}`} onClick={() => setTab('confirm')}><span>To confirm</span><b>{k.toConfirm}</b><small>{queues.confirm.at(-1) ? `oldest ${ago(queues.confirm.at(-1)!.placedAt, m.now)}` : 'all confirmed'}</small></div>
        <div className="kpi click" onClick={() => setTab('pack')}><span>To pack</span><b>{k.toPack}</b><small>paid or cash on delivery</small></div>
        <div className="kpi click" onClick={() => setTab('ship')}><span>To ship</span><b>{k.toShip}</b><small>packed, waiting for the courier</small></div>
        {owner
          ? <div className="kpi click" onClick={() => setSettle(true)}><span>Cash with couriers</span><b>{lkr(k.withCourier)}</b><small>{courierCount} delivered COD orders · mark when paid over</small></div>
          : <div className="kpi click" onClick={() => setTab('pay')}><span>Waiting for payment</span><b>{k.awaitingPayment}</b><small>bank transfers, don't pack yet</small></div>}
      </div>

      <div className="today-grid">
        <section className="card q">
          <div className="card-h">
            <div className="seg">
              {([['confirm', 'To confirm'], ['pack', 'To pack'], ['ship', 'To ship'], ['pay', 'Waiting for payment']] as [Tab, string][]).map(([t, l]) => (
                <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}<em>{queues[t].length}</em></button>
              ))}
            </div>
            <span>{tab === 'ship' ? 'Oldest first' : 'Newest first'}</span>
          </div>
          <div className="q-list">
            <div className="oq h"><span /><span>Order</span><span>Customer</span><span>Items</span><span>Total</span><span>Payment</span><span /></div>
            {(tab === 'ship' ? [...list].reverse() : list).map(o => (
              <div key={o.id} className={`oq${o.id === latest ? ' fresh' : ''}`} onClick={() => openOrder(o.id)}>
                <Thumbs o={o} />
                <span><b>{o.orderNo}</b><small>{o.placedAt.startsWith(m.today) ? timeLabel(o.placedAt.slice(11)) : dateLabel(o.placedAt)}</small></span>
                <span><b>{o.customer.name}</b><small>{o.customer.city}, {o.customer.district}</small></span>
                <span className="ell">{o.lines[0]!.name} · {o.lines[0]!.colour} · {o.lines[0]!.size}{o.lines.length > 1 && <small>+ {o.lines.length - 1} more</small>}</span>
                <span><b>{lkr(o.total)}</b><small>{o.delivery ? `with ${lkr(o.delivery)} delivery` : 'free delivery'}</small></span>
                <span><PayPill o={o} /></span>
                <span className="end"><NextStep o={o} actor={actor} onShip={onShip} /></span>
              </div>
            ))}
            {!list.length && <p className="muted empty-q">Nothing here. Nice work.</p>}
          </div>
        </section>

        <div className="today-side">
          {owner && (
            <section className="card">
              <div className="card-h"><h3>Sales, last 14 days</h3><span>{lkrShort(total14)} · {orders14} orders</span></div>
              <div className="dcols">
                {days.map(d => {
                  const wd = weekday(d.date);
                  return <div key={d.date} className={d.date === m.today ? 'now' : wd === 0 || wd === 6 ? 'we' : ''} title={`${dateLabel(d.date)}: ${lkr(d.sales)}, ${d.orders} orders`}>
                    <em>{lkrShort(d.sales)}</em><i style={{ height: `${(d.sales / top) * 100}%` }} /><span>{d.date === m.today ? 'Today' : 'SMTWTFS'[wd]}</span>
                  </div>;
                })}
              </div>
            </section>
          )}
          <section className="card low-card">
            <div className="card-h"><h3>Running low</h3><span>{m.low.filter(v => available(v) === 0).length} sold out · {m.low.filter(v => available(v) > 0).length} at {m.doc.settings.lowStockAt} or fewer</span></div>
            <div className="low">
              {m.low.slice(0, owner ? 6 : 10).map(v => (
                <div key={v.id}>
                  <img src={m.thumb(v.productId)} alt="" />
                  <span><b>{m.productById.get(v.productId)?.name}</b><small>{v.colour} · {v.size}</small></span>
                  <span><span className={`left${available(v) === 0 ? ' out' : ''}`}>{available(v) === 0 ? 'Sold out' : `${available(v)} left`}</span>
                    <Button className="sm" onClick={async () => { await store.restock(v.id, 6, actor); toast(`+6 ${v.colour} ${v.size} added to stock`); }}>+6</Button></span>
                </div>
              ))}
            </div>
            <button className="link" onClick={() => go('/products/low')}>See all low stock</button>
          </section>
        </div>
      </div>
      {settle && <SettleDialog actor={actor} onClose={() => setSettle(false)} />}
    </Page>
  );
}
