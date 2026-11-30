// Order pieces shared by Today and Orders: the next-step button, the order
// drawer (timeline, items, payment, exchanges, packing slip), and the ship,
// cancel and courier-cash dialogs.

import { useState } from 'react';
import { Button, Drawer, Field, Icon, Modal, Pill, WaBubble, useToast } from '@demo/shell';
import { moneyState, returnBlock, stepBlock, type Order, type OrderStatus, type ReturnRequest } from '@demo/engine-catalogue';
import { store } from '../../data/store.ts';
import { useModel } from '../model.tsx';
import { lkr, methodLabel, moneyLabel, moneyTone, statusLabel, statusTone, timeLabel, when } from '../format.ts';

export const STEP_VERB: Partial<Record<OrderStatus, string>> = { confirmed: 'Confirm', packed: 'Mark packed', shipped: 'Ship', delivered: 'Delivered' };

/** The one button a list row shows: what to do next with this order. */
export function NextStep({ o, actor, onShip, small = true }: { o: Order; actor: string; onShip: (o: Order) => void; small?: boolean }) {
  const toast = useToast();
  const ms = moneyState(o);
  const cls = small ? 'sm' : '';
  if (o.method === 'bank' && ms === 'awaiting' && o.status !== 'cancelled') {
    return o.paymentRef
      ? <Button kind="fill" className={cls} onClick={async e => { e.stopPropagation(); await store.confirmBankPayment(o.id, o.paymentRef!.replace('slip: ', ''), actor); toast(`${o.orderNo}: bank payment confirmed`); }}>Confirm payment</Button>
      : <Button className={cls} onClick={async e => { e.stopPropagation(); await store.sendBankReminder(o.id); toast(`Reminder sent to ${o.customer.name.split(' ')[0]} on WhatsApp`); }}>Remind</Button>;
  }
  const to = o.status === 'placed' ? 'confirmed' : o.status === 'confirmed' ? 'packed' : o.status === 'packed' ? 'shipped' : o.status === 'shipped' ? 'delivered' : null;
  if (!to) return null;
  const block = stepBlock(o, to, { courier: 'x', trackingNo: 'x' });
  return (
    <Button kind="fill" className={cls} disabled={!!block} title={block ?? undefined} onClick={async e => {
      e.stopPropagation();
      if (to === 'shipped') return onShip(o);
      await store.advanceOrder(o.id, to, { actor });
      toast(`${o.orderNo}: ${statusLabel[to].toLowerCase()}`);
    }}>{STEP_VERB[to]}</Button>
  );
}

export function PayPill({ o }: { o: Order }) {
  const ms = moneyState(o);
  const text = ms === 'paid' ? `Paid · ${o.method === 'cod' ? 'cash' : methodLabel[o.method]}`
    : ms === 'awaiting' && o.method === 'bank' ? (o.paymentRef ? 'Slip sent, check it' : 'Waiting for slip')
    : moneyLabel[ms];
  return <Pill tone={moneyTone(ms)}>{text}</Pill>;
}

export function Thumbs({ o }: { o: Order }) {
  const m = useModel();
  return <span className="th">{o.lines.slice(0, 2).map((l, i) => <img key={i} src={m.thumb(l.productId)} alt="" />)}</span>;
}

/* ------------------------------------------------------------ ship */

export function ShipDialog({ order, actor, onClose }: { order: Order; actor: string; onClose: () => void }) {
  const m = useModel();
  const toast = useToast();
  const couriers = m.doc.settings.couriers;
  const [courier, setCourier] = useState(couriers[0]!);
  const [no, setNo] = useState(`${courier === couriers[0] ? 'IE' : 'QD'}${String(Date.now()).slice(-6)}`);
  const [err, setErr] = useState('');
  return (
    <Modal title={`Ship ${order.orderNo}`} onClose={onClose} foot={<>
      <Button kind="ghost" onClick={onClose}>Cancel</Button>
      <Button kind="fill" icon="truck" onClick={async () => {
        try { await store.advanceOrder(order.id, 'shipped', { actor, courier, trackingNo: no }); toast(`${order.orderNo} shipped · WhatsApp sent with tracking number`); onClose(); }
        catch (e) { setErr((e as Error).message); }
      }}>Mark shipped</Button>
    </>}>
      <p className="muted" style={{ margin: 0 }}>{order.customer.name} · {order.customer.city}, {order.customer.district} · {order.method === 'cod' ? `courier collects ${lkr(order.total)}` : 'already paid'}</p>
      <Field label="Courier">
        <div className="pick-row">{couriers.map(c => <button key={c} className={`chip${c === courier ? ' on' : ''}`} onClick={() => { setCourier(c); setNo(`${c === couriers[0] ? 'IE' : 'QD'}${String(Date.now()).slice(-6)}`); }}>{c}</button>)}</div>
      </Field>
      <Field label="Tracking number" hint="From the courier's waybill. It goes to the customer on WhatsApp.">
        <input value={no} onChange={e => setNo(e.target.value.toUpperCase())} />
      </Field>
      {err && <p className="err">{err}</p>}
    </Modal>
  );
}

/* ------------------------------------------------------------ cancel */

const CANCEL_REASONS = ['Customer asked', 'Out of stock', 'Could not reach customer', 'Duplicate order'];

export function CancelDialog({ order, actor, onClose }: { order: Order; actor: string; onClose: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState(CANCEL_REASONS[0]!);
  return (
    <Modal title={`Cancel ${order.orderNo}?`} onClose={onClose} foot={<>
      <Button kind="ghost" onClick={onClose}>Keep the order</Button>
      <Button kind="danger" onClick={async () => { await store.advanceOrder(order.id, 'cancelled', { actor, note: reason }); toast(`${order.orderNo} cancelled · stock released`); onClose(); }}>Cancel order</Button>
    </>}>
      <p style={{ margin: 0 }}>The items go back on sale and the customer gets a WhatsApp message.{order.payment === 'paid' ? ` The ${lkr(order.total)} card payment is refunded.` : ''}</p>
      <Field label="Reason"><div className="pick-row">{CANCEL_REASONS.map(r => <button key={r} className={`chip${r === reason ? ' on' : ''}`} onClick={() => setReason(r)}>{r}</button>)}</div></Field>
    </Modal>
  );
}

/* ------------------------------------------------------------ courier cash */

export function SettleDialog({ actor, onClose }: { actor: string; onClose: () => void }) {
  const m = useModel();
  const toast = useToast();
  const held = m.doc.orders.filter(o => moneyState(o) === 'with_courier');
  const by = m.doc.settings.couriers.map(c => ({ c, list: held.filter(o => o.courier === c) })).filter(x => x.list.length);
  const [pick, setPick] = useState(by[0]?.c ?? '');
  const list = by.find(x => x.c === pick)?.list ?? [];
  const total = list.reduce((t, o) => t + o.total, 0);
  return (
    <Modal title="Cash with couriers" wide onClose={onClose} foot={<>
      <Button kind="ghost" onClick={onClose}>Close</Button>
      <Button kind="fill" disabled={!list.length} onClick={async () => { await store.settleCod(list.map(o => o.id), actor); toast(`${lkr(total)} from ${pick} marked as received`); onClose(); }}>Received {lkr(total)} from {pick}</Button>
    </>}>
      <p style={{ margin: 0 }} className="muted">Couriers pay over the cash they collect once a week. When their transfer arrives, mark it here.</p>
      <div className="pick-row">{by.map(x => <button key={x.c} className={`chip${x.c === pick ? ' on' : ''}`} onClick={() => setPick(x.c)}>{x.c} · {x.list.length} parcels · {lkr(x.list.reduce((t, o) => t + o.total, 0))}</button>)}</div>
      <div className="mini-list">
        {list.map(o => <div key={o.id}><b>{o.orderNo}</b><span>{o.customer.name} · {o.customer.district}</span><span className="muted">{when(o.paidAt!, m.today)}</span><b>{lkr(o.total)}</b></div>)}
        {!list.length && <p className="muted">Nothing waiting: all courier cash is in.</p>}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------ drawer */

const LOG: Record<string, string> = {
  placed: 'Order placed', paid: 'Payment received', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Handed to courier',
  delivered: 'Delivered', cancelled: 'Cancelled', cod_settled: 'Courier paid over the cash', return_requested: 'Exchange asked for', return_closed: 'Exchange finished',
};
const RET_LABEL: Record<ReturnRequest['status'], string> = { requested: 'Waiting for you', approved: 'Approved, parcel on its way back', received: 'Received', closed: 'Done', rejected: 'Rejected' };

export function OrderDrawer({ orderId, actor, onClose, onShip }: { orderId: string; actor: string; onClose: () => void; onShip: (o: Order) => void }) {
  const m = useModel();
  const toast = useToast();
  const [cancel, setCancel] = useState(false);
  const o = m.orderById.get(orderId);
  if (!o) return null;
  const returns = m.doc.returns.filter(r => r.orderId === o.id);
  const msgs = m.doc.messages.filter(x => x.orderId === o.id);
  const canCancel = ['placed', 'confirmed', 'packed'].includes(o.status);
  const wa = `https://wa.me/94${o.customer.phone.replace(/\D/g, '').slice(1)}`;
  return (
    <Drawer onClose={onClose}>
      <div className="od">
        <header className="od-h">
          <div><h2>{o.orderNo}</h2><p className="muted">{when(o.placedAt, m.today)} · {o.lines.reduce((t, l) => t + l.qty, 0)} items</p></div>
          <Pill tone={statusTone(o.status)}>{statusLabel[o.status]}</Pill>
        </header>
        <div className="od-act">
          <NextStep o={o} actor={actor} onShip={onShip} small={false} />
          <Button icon="printer" onClick={() => printSlip(o, m.thumb)}>Packing slip</Button>
          <a className="btn line" href={wa} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={16} />WhatsApp</a>
          {canCancel && <Button kind="danger" onClick={() => setCancel(true)}>Cancel</Button>}
        </div>

        <section className="od-sec">
          <h3>Customer</h3>
          <p><b>{o.customer.name}</b> · {o.customer.phone}<br />{o.customer.address}, {o.customer.city}, {o.customer.district}{o.note ? <><br /><i>Note: {o.note}</i></> : null}</p>
        </section>

        <section className="od-sec">
          <h3>Items</h3>
          {o.lines.map((l, i) => (
            <div key={i} className="od-line"><img src={m.thumb(l.productId)} alt="" /><span><b>{l.name}</b><small>{l.colour} · {l.size === 'Free' ? 'One size' : l.size} · × {l.qty}</small></span><b>{lkr(l.unitPrice * l.qty)}</b></div>
          ))}
          <dl className="kv od-sum">
            <dt>Items</dt><dd>{lkr(o.subtotal)}</dd>
            {o.discount > 0 && <><dt>Promo {o.promoCode}</dt><dd>−{lkr(o.discount)}</dd></>}
            <dt>Delivery</dt><dd>{o.delivery ? lkr(o.delivery) : 'Free'}</dd>
            <dt><b>Total</b></dt><dd><b>{lkr(o.total)}</b></dd>
            <dt>Payment</dt><dd>{methodLabel[o.method]} · <PayPill o={o} />{o.paymentRef ? <small className="muted"> · {o.paymentRef}</small> : null}</dd>
            {o.trackingNo && <><dt>Courier</dt><dd>{o.courier} · {o.trackingNo}</dd></>}
          </dl>
        </section>

        {returns.length > 0 && (
          <section className="od-sec">
            <h3>Exchange</h3>
            {returns.map(r => (
              <div key={r.id} className="od-ret">
                <p><b>{r.reason}</b> · {RET_LABEL[r.status]}<br />
                  {r.lines.map((l, i) => {
                    const from = m.variantById.get(l.variantId); const to = l.swapTo ? m.variantById.get(l.swapTo) : null;
                    return <span key={i}>{m.productById.get(from?.productId ?? '')?.name}: {from?.colour} {from?.size}{to ? ` → ${to.colour} ${to.size}` : ''}<br /></span>;
                  })}
                </p>
                <div className="row2">
                  {r.status === 'requested' && <><Button kind="fill" className="sm" onClick={async () => { try { await store.approveReturn(r.id, actor); toast('Exchange approved · new size held · WhatsApp sent'); } catch (e) { toast((e as Error).message, 'err'); } }}>Approve</Button><Button className="sm" onClick={async () => { await store.rejectReturn(r.id, actor); toast('Exchange rejected'); }}>Reject</Button></>}
                  {r.status === 'approved' && <Button kind="fill" className="sm" onClick={async () => { await store.receiveReturn(r.id, actor); toast('Parcel back · old size restocked · new size sent'); }}>Parcel received, send the new size</Button>}
                </div>
              </div>
            ))}
          </section>
        )}
        {o.status === 'delivered' && !returns.length && <p className="muted small">{returnBlock(o, m.today, m.doc.settings) ?? `The customer can ask for an exchange until ${m.doc.settings.exchangeDays} days after delivery.`}</p>}

        <section className="od-sec">
          <h3>Timeline</h3>
          <ul className="od-tl">{[...o.timeline].reverse().map((t, i) => <li key={i}><b>{when(t.at, m.today)}</b><span>{LOG[t.status] ?? t.status}{t.note ? ` · ${t.note}` : ''}</span><small>{t.by}</small></li>)}</ul>
        </section>

        {msgs.length > 0 && (
          <section className="od-sec">
            <h3>WhatsApp sent</h3>
            {msgs.slice(0, 3).map(x => <WaBubble key={x.id} from="Lanka Threads" to={x.to} body={x.body} time={timeLabel(x.at.slice(11, 16))} />)}
          </section>
        )}
      </div>
      {cancel && <CancelDialog order={o} actor={actor} onClose={() => setCancel(false)} />}
    </Drawer>
  );
}

/* ------------------------------------------------------------ packing slip */

function printSlip(o: Order, thumb: (id: string) => string) {
  const w = window.open('', '_blank', 'width=720,height=900');
  if (!w) return;
  const rows = o.lines.map(l => `<tr><td><img src="${location.origin}${thumb(l.productId)}"></td><td>${l.name}<br><small>${l.colour} · ${l.size === 'Free' ? 'One size' : l.size}</small></td><td>${l.qty}</td><td>☐</td></tr>`).join('');
  w.document.write(`<!doctype html><title>Packing slip ${o.orderNo}</title><style>
    body{font:14px/1.45 system-ui,sans-serif;margin:28px;color:#111} h1{font:400 26px Georgia,serif;margin:0} .top{display:flex;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:10px}
    table{width:100%;border-collapse:collapse;margin-top:16px} td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left} img{width:40px;height:50px;object-fit:cover} small{color:#666}
    .to{margin-top:14px;padding:12px;border:1.5px solid #111;font-size:16px} .cod{margin-top:10px;font-size:18px;font-weight:700}
  </style><div class="top"><div><h1>Lanka Threads</h1><small>Packing slip</small></div><div style="text-align:right"><b>${o.orderNo}</b><br><small>${o.placedAt.replace('T', ' ')}</small></div></div>
  <div class="to"><b>${o.customer.name}</b> · ${o.customer.phone}<br>${o.customer.address}, ${o.customer.city}<br>${o.customer.district}</div>
  ${o.method === 'cod' ? `<p class="cod">Cash on delivery: collect LKR ${(o.total / 100).toLocaleString()}</p>` : '<p><b>Paid online</b>, nothing to collect.</p>'}
  <table><tr><th></th><th>Item</th><th>Qty</th><th>Packed</th></tr>${rows}</table>
  ${o.note ? `<p><b>Note:</b> ${o.note}</p>` : ''}<p><small>Thank you for shopping with us. Wrong size? Exchange within 7 days: threads.oreveon.com/track</small></p>
  <script>setTimeout(()=>print(),300)<\/script>`);
  w.document.close();
}
