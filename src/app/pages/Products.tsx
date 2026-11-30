// Products and stock: every style with its stock per colour and size (held
// for open orders shown separately), restock after a delivery from the
// tailor, a shelf count, and (owner only) adding or editing a product.

import { useState } from 'react';
import { Button, Field, Modal, Page, Pill, Search, Segmented, useToast } from '@demo/shell';
import { rupees } from '@demo/engine-membership';
import { available, onSale, sizeRank, unitPrice, type Product, type Variant } from '@demo/engine-catalogue';
import { store } from '../../data/store.ts';
import { COLOURS, FREE, MEN, WOMEN } from '../../config.ts';
import { useModel } from '../model.tsx';
import { lkr } from '../format.ts';

const groupOf: Record<string, string> = { dresses: 'women', tops: 'women', sets: 'women', shirts: 'men', tees: 'men', batik: 'batik' };
const sizesFor = (cat: string) => (groupOf[cat] === 'men' ? MEN : groupOf[cat] === 'batik' ? FREE : WOMEN);

export function Products({ owner, actor, start }: { owner: boolean; actor: string; start?: string }) {
  const m = useModel();
  const [cat, setCat] = useState(start === 'low' ? 'low' : '');
  const [q, setQ] = useState('');
  const [stock, setStock] = useState<string | null>(null);
  const [edit, setEdit] = useState<Product | 'new' | null>(null);
  const lowIds = new Set(m.low.map(v => v.productId));
  const list = m.doc.products.filter(p =>
    (cat === '' ? true : cat === 'low' ? lowIds.has(p.id) : cat === 'hidden' ? !p.active : p.categoryId === cat)
    && (!q || p.name.toLowerCase().includes(q.toLowerCase())));
  const sold = new Map<string, number>();
  for (const o of m.doc.orders) if (o.placedAt >= `${m.today.slice(0, 8)}01` && o.status !== 'cancelled') for (const l of o.lines) sold.set(l.productId, (sold.get(l.productId) ?? 0) + l.qty);

  return (
    <Page title="Products & stock" sub={<span className="muted">{m.doc.products.length} styles · {m.doc.variants.length} sizes and colours</span>} className="products"
      actions={owner && <Button kind="fill" icon="plus" onClick={() => setEdit('new')}>Add product</Button>}>
      <div className="tools">
        <div className="chips">
          {[['', 'All'], ...m.doc.categories.map(c => [c.id, c.name]), ['low', `Low stock (${lowIds.size})`], ['hidden', 'Hidden']].map(([id, l]) =>
            <button key={id} className={`chip${cat === id ? ' on' : ''}`} onClick={() => setCat(id!)}>{l}</button>)}
        </div>
        <span className="sp" />
        <Search value={q} onChange={setQ} placeholder="Find a product" />
      </div>
      <section className="card grow prod-list">
        <div className="pr h"><span /><span>Product</span><span>Price</span><span>Stock left by size (held for orders in brackets)</span><span>This month</span><span /></div>
        {list.map(p => {
          const vs = m.doc.variants.filter(v => v.productId === p.id);
          const colours = [...new Set(vs.map(v => v.colour))];
          const sizes = [...new Set(vs.map(v => v.size))].sort((a, b) => sizeRank(a) - sizeRank(b));
          return (
            <div key={p.id} className={`pr${p.active ? '' : ' off'}`}>
              <img src={`/${p.images[0]}`} alt="" />
              <span><b>{p.name}</b><small>{m.catById.get(p.categoryId)?.name}{!p.active && ' · hidden from the shop'}{p.tags.includes('new') && ' · new'}</small></span>
              <span>{onSale(p) ? <><s className="muted">{lkr(p.price)}</s><br /><b className="sale">{lkr(unitPrice(p))}</b></> : <b>{lkr(p.price)}</b>}</span>
              <div className="sgrid" style={{ gridTemplateColumns: `90px repeat(${sizes.length}, 52px)` }}>
                {colours.map(c => [
                  <span key={c} className="cl"><i style={{ background: COLOURS[c] ?? '#ccc' }} />{c}</span>,
                  ...sizes.map(s => {
                    const v = vs.find(x => x.colour === c && x.size === s);
                    if (!v) return <span key={c + s} />;
                    const a = available(v);
                    return <span key={c + s} className={`cell${a === 0 ? ' out' : a <= m.doc.settings.lowStockAt ? ' low' : ''}`} title={`${c} ${s}: ${v.stock} on the shelf, ${v.reserved} held for orders`}><small>{s === 'Free' ? 'One' : s}</small>{a}{v.reserved > 0 && <em>({v.reserved})</em>}</span>;
                  }),
                ])}
              </div>
              <span><b>{sold.get(p.id) ?? 0}</b><small>sold</small></span>
              <span className="end row2"><Button className="sm" onClick={() => setStock(p.id)}>Stock</Button>{owner && <Button className="sm" kind="ghost" onClick={() => setEdit(p)}>Edit</Button>}</span>
            </div>
          );
        })}
        {!list.length && <p className="muted empty-q">No products here.</p>}
      </section>
      {stock && <StockDialog productId={stock} actor={actor} onClose={() => setStock(null)} />}
      {edit && <ProductDialog product={edit === 'new' ? null : edit} actor={actor} onClose={() => setEdit(null)} />}
    </Page>
  );
}

/* ------------------------------------------------------------ stock */

function StockDialog({ productId, actor, onClose }: { productId: string; actor: string; onClose: () => void }) {
  const m = useModel();
  const toast = useToast();
  const p = m.productById.get(productId)!;
  const vs = m.doc.variants.filter(v => v.productId === productId).sort((a, b) => a.colour.localeCompare(b.colour) || sizeRank(a.size) - sizeRank(b.size));
  const [mode, setMode] = useState<'add' | 'count'>('add');
  const [val, setVal] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  async function save() {
    try {
      let n = 0;
      for (const v of vs) {
        const raw = val[v.id]?.trim();
        if (!raw) continue;
        const x = Number(raw);
        if (mode === 'add') { if (x > 0) { await store.restock(v.id, x, actor); n++; } }
        else if (x !== v.stock) { await store.countStock(v.id, x, actor); n++; }
      }
      toast(n ? `${p.name}: ${n} size${n > 1 ? 's' : ''} updated` : 'Nothing changed');
      onClose();
    } catch (e) { setErr((e as Error).message); }
  }
  return (
    <Modal title={`Stock · ${p.name}`} wide onClose={onClose} foot={<><Button kind="ghost" onClick={onClose}>Cancel</Button><Button kind="fill" onClick={save}>{mode === 'add' ? 'Add to stock' : 'Save the count'}</Button></>}>
      <Segmented value={mode} onChange={v => { setMode(v); setVal({}); }} options={[{ value: 'add', label: 'New stock arrived' }, { value: 'count', label: 'Shelf count' }]} />
      <p className="muted small" style={{ margin: 0 }}>{mode === 'add' ? 'Type how many came in from the tailor for each size.' : 'Type what is on the shelf now. Items held for open orders count as on the shelf.'}</p>
      <div className="stock-table">
        <div className="st h"><span>Colour · size</span><span>On shelf</span><span>Held</span><span>For sale</span><span>{mode === 'add' ? 'Arrived +' : 'Counted'}</span></div>
        {vs.map(v => (
          <div key={v.id} className="st">
            <span><i className="dot" style={{ background: COLOURS[v.colour] ?? '#ccc' }} />{v.colour} · {v.size === 'Free' ? 'One size' : v.size}</span>
            <span>{v.stock}</span><span>{v.reserved || '-'}</span>
            <span className={available(v) === 0 ? 'sale' : ''}>{available(v)}</span>
            <input inputMode="numeric" value={val[v.id] ?? ''} placeholder={mode === 'add' ? '0' : String(v.stock)} onChange={e => setVal(s => ({ ...s, [v.id]: e.target.value.replace(/\D/g, '') }))} />
          </div>
        ))}
      </div>
      {err && <p className="err">{err}</p>}
    </Modal>
  );
}

/* ------------------------------------------------------------ add / edit */

function ProductDialog({ product, actor, onClose }: { product: Product | null; actor: string; onClose: () => void }) {
  const m = useModel();
  const toast = useToast();
  const [p, setP] = useState<Product>(() => product ?? {
    id: '', slug: '', name: '', categoryId: 'dresses', description: '', fabric: '100% linen, pre-washed',
    care: 'Cool machine wash, line dry in shade', price: rupees(6500), images: ['img/p/sun-dress.webp'], tags: ['new'], addedOn: m.today, active: true,
  });
  const old = m.doc.variants.filter(v => v.productId === p.id);
  const [colours, setColours] = useState<string[]>(() => [...new Set(old.map(v => v.colour))].concat(product ? [] : ['Sand']));
  const [sizes, setSizes] = useState<string[]>(() => old.length ? [...new Set(old.map(v => v.size))] : sizesFor(p.categoryId));
  const [err, setErr] = useState('');
  const set = <K extends keyof Product>(k: K, v: Product[K]) => setP(x => ({ ...x, [k]: v }));
  const money = (c?: number) => (c === undefined ? '' : String(c / 100));
  const toggle = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);
  const all = sizesFor(p.categoryId);

  async function save() {
    try {
      const slug = p.slug || p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const variants: Variant[] = colours.flatMap(c => sizes.filter(s => all.includes(s)).sort((a, b) => sizeRank(a) - sizeRank(b)).map(s => {
        const was = old.find(v => v.colour === c && v.size === s);
        return was ?? { id: '', productId: p.id, size: s, colour: c, sku: `LT-${slug.slice(0, 4).toUpperCase()}-${c.slice(0, 3).toUpperCase()}-${s}`, stock: 0, reserved: 0 };
      }));
      await store.saveProduct({ ...p, slug }, variants, actor);
      toast(product ? `${p.name} saved` : `${p.name} added: set its stock next`);
      onClose();
    } catch (e) { setErr((e as Error).message); }
  }

  return (
    <Modal title={product ? `Edit ${product.name}` : 'Add a product'} wide onClose={onClose} foot={<><Button kind="ghost" onClick={onClose}>Cancel</Button><Button kind="fill" onClick={save}>{product ? 'Save' : 'Add product'}</Button></>}>
      <div className="grid2">
        <Field label="Name"><input value={p.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Unawatuna linen dress" /></Field>
        <Field label="Show in the shop"><div className="pick-row"><button className={`chip${p.active ? ' on' : ''}`} onClick={() => set('active', true)}>Visible</button><button className={`chip${!p.active ? ' on' : ''}`} onClick={() => set('active', false)}>Hidden</button></div></Field>
      </div>
      <Field label="Category"><div className="pick-row">{m.doc.categories.map(c => <button key={c.id} className={`chip${p.categoryId === c.id ? ' on' : ''}`} onClick={() => { set('categoryId', c.id); if (!old.length) setSizes(sizesFor(c.id)); }}>{c.name}</button>)}</div></Field>
      <div className="grid2">
        <Field label="Price (LKR)"><input inputMode="numeric" value={money(p.price)} onChange={e => set('price', rupees(Number(e.target.value.replace(/\D/g, '')) || 0))} /></Field>
        <Field label="Sale price (LKR)" hint="Leave empty when not on sale"><input inputMode="numeric" value={money(p.salePrice)} onChange={e => set('salePrice', e.target.value.trim() ? rupees(Number(e.target.value.replace(/\D/g, '')) || 0) : undefined)} /></Field>
      </div>
      <Field label="Description"><textarea rows={2} value={p.description} onChange={e => set('description', e.target.value)} /></Field>
      <div className="grid2">
        <Field label="Fabric"><input value={p.fabric} onChange={e => set('fabric', e.target.value)} /></Field>
        <Field label="Care"><input value={p.care} onChange={e => set('care', e.target.value)} /></Field>
      </div>
      <Field label="Labels"><div className="pick-row">{(['new', 'bestseller'] as const).map(t => <button key={t} className={`chip${p.tags.includes(t) ? ' on' : ''}`} onClick={() => set('tags', toggle(p.tags, t))}>{t === 'new' ? 'New in' : 'Best seller'}</button>)}</div></Field>
      <Field label="Sizes"><div className="pick-row">{all.map(s => <button key={s} className={`chip${sizes.includes(s) ? ' on' : ''}`} onClick={() => setSizes(toggle(sizes, s))}>{s === 'Free' ? 'One size' : s}</button>)}</div></Field>
      <Field label="Colours" hint="New colours start with no stock; add it from Stock after saving.">
        <div className="pick-row">{Object.keys(COLOURS).map(c => <button key={c} className={`chip${colours.includes(c) ? ' on' : ''}`} onClick={() => setColours(toggle(colours, c))}><i className="dot" style={{ background: COLOURS[c] }} />{c}</button>)}</div>
      </Field>
      {product && <p className="muted small" style={{ margin: 0 }}>Photos stay as they are in this demo. In a real shop you upload them here.</p>}
      {err && <p className="err">{err}</p>}
      {!product && <Pill tone="info">The new product uses a sample photo in this demo</Pill>}
    </Modal>
  );
}
