// Reports (owner): sales over time, what sells, sizes, payment methods,
// where parcels go and where the money is. Colourful on purpose: the dataviz
// palette in its fixed order, with values in every legend.

import { useState } from 'react';
import { Card, Donut, HBars, Legend, Page, Segmented } from '@demo/shell';
import { addDays } from '@demo/engine-membership';
import {
  counts, districtMix, moneyState, paymentMix, returnRate, salesByDay, sizeMix, topProducts, type PayMethod,
} from '@demo/engine-catalogue';
import { useModel } from '../model.tsx';
import { dateLabel, lkr, lkrShort, methodLabel } from '../format.ts';

const PALETTE = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#4a3aa7'];
const METHOD_ORDER: PayMethod[] = ['cod', 'card', 'lankaqr', 'bank'];

export function Reports() {
  const m = useModel();
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const n = Number(days);
  const from = addDays(m.today, -(n - 1));
  const prevFrom = addDays(from, -n);
  const inRange = m.doc.orders.filter(o => o.placedAt.slice(0, 10) >= from && counts(o));
  const prev = m.doc.orders.filter(o => o.placedAt.slice(0, 10) >= prevFrom && o.placedAt.slice(0, 10) < from && counts(o));
  const sales = inRange.reduce((t, o) => t + o.total, 0);
  const prevSales = prev.reduce((t, o) => t + o.total, 0);
  const change = prevSales ? Math.round(((sales - prevSales) / prevSales) * 100) : 0;
  const byDay = salesByDay(m.doc.orders, from, m.today);
  // weekly buckets for 90 days, days otherwise
  const bars = n === 90
    ? Array.from({ length: 13 }, (_, i) => byDay.slice(i * 7, i * 7 + 7)).map(w => ({ label: dateLabel(w[0]!.date), value: w.reduce((t, d) => t + d.sales, 0), orders: w.reduce((t, d) => t + d.orders, 0) }))
    : byDay.map(d => ({ label: n === 7 ? new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) : String(Number(d.date.slice(8))), value: d.sales, orders: d.orders }));
  const top = Math.max(1, ...bars.map(b => b.value));
  const pay = paymentMix(m.doc.orders, from, m.today);
  const payTotal = pay.reduce((t, p) => t + p.sales, 0);
  const prods = topProducts(m.doc.orders, from, m.today, 6);
  const sizes = sizeMix(m.doc.orders, from, m.today);
  const sizeTotal = sizes.reduce((t, s) => t + s.qty, 0);
  const places = districtMix(m.doc.orders, from, m.today, 6);
  const placeTop = Math.max(1, ...places.map(p => p.orders));
  const money = { paid: 0, with_courier: 0, cod_due: 0, awaiting: 0 } as Record<string, number>;
  for (const o of inRange) { const s = moneyState(o); if (s in money) money[s] = (money[s] ?? 0) + o.total; }
  const moneyParts = [
    { label: 'In the bank', value: money.paid!, color: PALETTE[2]! },
    { label: 'With couriers', value: money.with_courier!, color: PALETTE[0]! },
    { label: 'COD not delivered yet', value: money.cod_due!, color: PALETTE[3]! },
    { label: 'Waiting for transfer', value: money.awaiting!, color: PALETTE[1]! },
  ];

  return (
    <Page title="Reports" className="reports" sub={<Segmented value={days} onChange={setDays} options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} />}>
      <div className="kpis5">
        <div className="kpi"><span>Sales</span><b>{lkr(sales)}</b><small className={change >= 0 ? 'up' : 'down'}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)}% on the {n} days before</small></div>
        <div className="kpi"><span>Orders</span><b>{inRange.length}</b><small>{(inRange.length / n).toFixed(1)} a day</small></div>
        <div className="kpi"><span>Average order</span><b>{lkr(Math.round(sales / Math.max(1, inRange.length) / 100) * 100)}</b><small>{(inRange.reduce((t, o) => t + o.lines.reduce((s, l) => s + l.qty, 0), 0) / Math.max(1, inRange.length)).toFixed(1)} items per order</small></div>
        <div className="kpi"><span>Free delivery</span><b>{Math.round((inRange.filter(o => !o.delivery).length / Math.max(1, inRange.length)) * 100)}%</b><small>of orders passed {lkr(m.doc.settings.freeOver)}</small></div>
        <div className="kpi"><span>Exchanges</span><b>{returnRate(m.doc.orders, m.doc.returns, from, m.today)}%</b><small>of delivered orders came back</small></div>
      </div>
      <div className="rep-grid">
        <Card title={n === 90 ? 'Sales by week' : 'Sales by day'} extra={<span>{lkrShort(sales)} · {inRange.length} orders</span>} className="span2">
          <div className="dcols big">
            {bars.map((b, i) => <div key={i} title={`${b.label}: ${lkr(b.value)}, ${b.orders} orders`}><em>{n === 30 ? '' : lkrShort(b.value)}</em><i style={{ height: `${(b.value / top) * 100}%` }} /><span>{b.label}</span></div>)}
          </div>
        </Card>
        <Card title="How people paid" extra={<span>by value</span>}>
          <div className="donut-row">
            <Donut parts={METHOD_ORDER.map((k, i) => ({ label: methodLabel[k], value: pay.find(p => p.method === k)?.sales ?? 0, color: PALETTE[i]! }))} label={<span><b>{inRange.length}</b>orders</span>} />
            <Legend items={METHOD_ORDER.map((k, i) => ({ label: methodLabel[k], color: PALETTE[i]!, value: `${Math.round(((pay.find(p => p.method === k)?.sales ?? 0) / Math.max(1, payTotal)) * 100)}%` }))} />
          </div>
        </Card>
        <Card title="Best sellers" extra={<span>items sold</span>}>
          <div className="tops">{prods.map((p, i) => (
            <div key={p.productId}><img src={m.thumb(p.productId)} alt="" /><span><b>{p.name}</b><small>{lkr(p.sales)}</small></span><span className="bar"><i style={{ width: `${(p.qty / prods[0]!.qty) * 100}%`, background: PALETTE[i % 6] }} /></span><b>{p.qty}</b></div>
          ))}</div>
        </Card>
        <Card title="Sizes sold" extra={<span>{sizeTotal} items</span>}>
          <div className="sizes-bars">{sizes.map((s, i) => (
            <div key={s.size}><i style={{ height: `${(s.qty / Math.max(1, ...sizes.map(x => x.qty))) * 100}%`, background: PALETTE[i % 6] }} /><b>{Math.round((s.qty / Math.max(1, sizeTotal)) * 100)}%</b><span>{s.size === 'Free' ? 'One' : s.size}</span></div>
          ))}</div>
        </Card>
        <Card title="Where parcels go" extra={<span>top districts</span>}>
          <HBars unit="" max={placeTop} rows={places.map((p, i) => ({ label: p.district, value: p.orders, color: PALETTE[i % 6]! }))} />
        </Card>
        <Card title="Where the money is" extra={<span>orders in these {n} days</span>}>
          <div className="donut-row">
            <Donut parts={moneyParts} label={<span><b>{lkrShort(sales)}</b>sales</span>} />
            <Legend items={moneyParts.map(p => ({ label: p.label, color: p.color, value: lkrShort(p.value) }))} />
          </div>
        </Card>
      </div>
    </Page>
  );
}
