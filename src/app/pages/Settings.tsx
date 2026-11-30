// Settings (owner): delivery fees and the free-delivery amount, the cash on
// delivery limit, stock and exchange rules, promo codes, and the activity log.

import { useState } from 'react';
import { Button, Card, Field, Page, Pill, useToast } from '@demo/shell';
import { rupees } from '@demo/engine-membership';
import type { Promo } from '@demo/engine-catalogue';
import { store } from '../../data/store.ts';
import { useModel } from '../model.tsx';
import { lkr, when } from '../format.ts';

const num = (s: string) => Number(s.replace(/[^\d]/g, '')) || 0;

export function Settings({ actor }: { actor: string }) {
  const m = useModel();
  const toast = useToast();
  const s = m.doc.settings;
  const [f, setF] = useState({
    colombo: String(s.delivery[0]!.fee / 100), other: String(s.otherFee / 100), freeOver: String(s.freeOver / 100),
    codLimit: String(s.codLimit / 100), lowStockAt: String(s.lowStockAt), exchangeDays: String(s.exchangeDays),
  });
  const [code, setCode] = useState({ code: '', percent: '10', min: '8000' });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF(x => ({ ...x, [k]: e.target.value.replace(/[^\d]/g, '') }));

  async function saveRules() {
    if (num(f.exchangeDays) < 1 || num(f.exchangeDays) > 30) return setErr('Exchange days must be between 1 and 30');
    if (num(f.codLimit) < 1000) return setErr('Set a cash on delivery limit of at least LKR 1,000');
    setErr('');
    await store.updateSettings({
      delivery: [{ ...s.delivery[0]!, fee: rupees(num(f.colombo)) }], otherFee: rupees(num(f.other)), freeOver: rupees(num(f.freeOver)),
      codLimit: rupees(num(f.codLimit)), lowStockAt: num(f.lowStockAt), exchangeDays: num(f.exchangeDays),
    }, actor);
    toast('Saved: the shop uses the new rules straight away');
  }
  async function savePromos(promos: Promo[], note: string) { await store.updateSettings({ promos }, actor); toast(note); }

  return (
    <Page title="Settings" className="settings">
      <div className="set-grid">
        <Card title="Delivery and payment">
          <div className="grid2">
            <Field label={`Delivery fee · ${s.delivery[0]!.districts.join(' and ')}`}><span className="unit"><input inputMode="numeric" value={f.colombo} onChange={set('colombo')} /><em>LKR</em></span></Field>
            <Field label="Delivery fee · rest of the island"><span className="unit"><input inputMode="numeric" value={f.other} onChange={set('other')} /><em>LKR</em></span></Field>
            <Field label="Free delivery from"><span className="unit"><input inputMode="numeric" value={f.freeOver} onChange={set('freeOver')} /><em>LKR</em></span></Field>
            <Field label="Cash on delivery up to"><span className="unit"><input inputMode="numeric" value={f.codLimit} onChange={set('codLimit')} /><em>LKR</em></span></Field>
            <Field label="Show &quot;Only N left&quot; from"><span className="unit"><input inputMode="numeric" value={f.lowStockAt} onChange={set('lowStockAt')} /><em>items</em></span></Field>
            <Field label="Size exchanges within"><span className="unit"><input inputMode="numeric" value={f.exchangeDays} onChange={set('exchangeDays')} /><em>days of delivery</em></span></Field>
          </div>
          {err && <p className="err">{err}</p>}
          <div className="row2"><Button kind="fill" onClick={saveRules}>Save</Button></div>
        </Card>
        <Card title="Promo codes" extra={<span>full-price items only</span>}>
          <div className="promos">
            {s.promos.map(p => (
              <div key={p.code}>
                <b>{p.code}</b><span>{p.percent}% off over {lkr(p.minSubtotal)}</span>
                <Pill tone={p.active ? 'paid' : 'mute'}>{p.active ? 'On' : 'Off'}</Pill>
                <Button className="sm" onClick={() => savePromos(s.promos.map(x => x.code === p.code ? { ...x, active: !x.active } : x), `${p.code} turned ${p.active ? 'off' : 'on'}`)}>{p.active ? 'Turn off' : 'Turn on'}</Button>
              </div>
            ))}
          </div>
          <div className="grid3">
            <Field label="New code"><input value={code.code} placeholder="AVURUDU15" onChange={e => setCode(c => ({ ...c, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))} /></Field>
            <Field label="% off"><input inputMode="numeric" value={code.percent} onChange={e => setCode(c => ({ ...c, percent: e.target.value.replace(/\D/g, '') }))} /></Field>
            <Field label="Over (LKR)"><input inputMode="numeric" value={code.min} onChange={e => setCode(c => ({ ...c, min: e.target.value.replace(/\D/g, '') }))} /></Field>
          </div>
          <div className="row2"><Button disabled={code.code.length < 3 || !num(code.percent) || num(code.percent) > 60 || s.promos.some(p => p.code === code.code)} onClick={async () => {
            await savePromos([...s.promos, { code: code.code, percent: num(code.percent), minSubtotal: rupees(num(code.min)), active: true }], `${code.code} added`);
            setCode({ code: '', percent: '10', min: '8000' });
          }}>Add code</Button></div>
        </Card>
        <Card title="Shop details">
          <dl className="kv">
            <dt>Name</dt><dd>{s.brand.name}</dd><dt>Address</dt><dd>{s.address}</dd><dt>Hours</dt><dd>{s.hours}</dd>
            <dt>Couriers</dt><dd>{s.couriers.join(', ')}</dd><dt>Bank</dt><dd>{s.bank.name} {s.bank.branch} · {s.bank.account}</dd>
          </dl>
          <p className="muted small">In a real shop these come from the shop's own account; card payments go through PayHere and messages through the WhatsApp Business API.</p>
        </Card>
        <Card title="Activity log" extra={<span>who changed what</span>}>
          <div className="audit">
            {m.doc.audit.slice(0, 30).map((a, i) => <div key={i}><small>{when(a.at, m.today)}</small><span><b>{a.actor}</b> · {a.action}</span><span className="muted">{a.detail}</span></div>)}
            {!m.doc.audit.length && <p className="muted">Changes to orders, stock and settings are listed here.</p>}
          </div>
        </Card>
      </div>
    </Page>
  );
}
