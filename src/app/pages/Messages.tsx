// WhatsApp outbox: every message the shop sent, filterable by kind, with a
// preview. Nothing is sent in the demo.

import { useState } from 'react';
import { Page, Pill, WaBubble } from '@demo/shell';
import { useModel } from '../model.tsx';
import { timeLabel, when } from '../format.ts';

const KIND: Record<string, string> = {
  order_placed: 'Order confirmation', order_paid: 'Payment received', order_shipped: 'Shipped', order_delivered: 'Delivered',
  order_cancelled: 'Cancelled', bank_reminder: 'Payment reminder', exchange_approved: 'Exchange',
};

export function Messages({ openOrder }: { openOrder: (id: string) => void }) {
  const m = useModel();
  const [kind, setKind] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const list = m.doc.messages.filter(x => !kind || x.template === kind);
  const cur = list.find(x => x.id === sel) ?? list[0];
  const today = m.doc.messages.filter(x => x.at.startsWith(m.today)).length;
  return (
    <Page title="Messages" sub={<span className="muted">WhatsApp updates sent to customers · {today} today · demo previews, nothing is sent</span>} className="messages">
      <div className="chips">
        <button className={`chip${!kind ? ' on' : ''}`} onClick={() => setKind('')}>All</button>
        {Object.entries(KIND).map(([k, l]) => <button key={k} className={`chip${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}>{l}</button>)}
      </div>
      <div className="msg-grid">
        <section className="card msg-list">
          {list.slice(0, 150).map(x => {
            const o = x.orderId ? m.orderById.get(x.orderId) : undefined;
            return (
              <button key={x.id} className={`msg${cur?.id === x.id ? ' on' : ''}`} onClick={() => setSel(x.id)}>
                <span><b>{o?.customer.name ?? x.to}</b><small>{x.body.slice(0, 86)}…</small></span>
                <span className="end"><Pill tone="mute">{KIND[x.template] ?? x.template}</Pill><small>{when(x.at, m.today)}</small></span>
              </button>
            );
          })}
        </section>
        <section className="card">
          {cur && <>
            <div className="card-h"><h3>{KIND[cur.template]}</h3>{cur.orderId && <button className="link" onClick={() => openOrder(cur.orderId!)}>Open order {m.orderById.get(cur.orderId)?.orderNo}</button>}</div>
            <WaBubble from="Lanka Threads" to={cur.to} body={cur.body} time={timeLabel(cur.at.slice(11, 16))} />
            <p className="muted small">{cur.body.length} characters · WhatsApp utility message. In a real shop this goes through the WhatsApp Business API, with SMS when WhatsApp isn't available.</p>
          </>}
        </section>
      </div>
    </Page>
  );
}
