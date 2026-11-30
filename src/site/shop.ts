// Shop listing: one page for New in, Women, Men, Batik, Sale and each
// category. Filters are pills (no dropdowns) and live in the address, so a
// filtered view can be shared or bookmarked.

import { available, onSale, sizeRank, unitPrice, type Product } from '@demo/engine-catalogue';
import { store } from '../data/store.ts';
import { $, boot, cardHtml, esc, swatch } from './common.ts';

type View = { key: string; title: string; sub: string; nav: string; test: (p: Product, cat: string) => boolean };
const groupOf: Record<string, string> = { dresses: 'women', tops: 'women', sets: 'women', shirts: 'men', tees: 'men', batik: 'batik' };
const VIEWS: Record<string, Omit<View, 'key'>> = {
  all: { title: 'Shop everything', sub: 'Every style in stock this season.', nav: '', test: () => true },
  new: { title: 'New in', sub: 'Added in the last three weeks.', nav: 'new', test: p => p.tags.includes('new') },
  women: { title: 'Women', sub: 'Linen dresses, tops and co-ord sets.', nav: 'women', test: (_, c) => groupOf[c] === 'women' },
  men: { title: 'Men', sub: 'Linen shirts, heavy cotton tees and shorts.', nav: 'men', test: (_, c) => groupOf[c] === 'men' },
  batik: { title: 'Batik', sub: 'Hand-waxed and dyed in small batches. Each piece is a little different.', nav: 'batik', test: (_, c) => c === 'batik' },
  sale: { title: 'Sale', sub: 'Last pieces of the season, while sizes last.', nav: 'sale', test: p => onSale(p) },
};
const PRICES: [string, string, (c: number) => boolean][] = [
  ['u5', 'Under 5,000', c => c < 500000], ['5-8', '5,000 – 8,000', c => c >= 500000 && c <= 800000], ['o8', 'Over 8,000', c => c > 800000],
];
const SORTS: [string, string][] = [['new', 'Newest'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['best', 'Best sellers']];

const q = new URLSearchParams(location.search);
let filtersOpen = false; // phones: the filter pills fold away behind one button
const state = {
  c: q.get('c') ?? 'all', cat: q.get('cat') ?? '', size: q.get('size') ?? '', colour: q.get('colour') ?? '',
  price: q.get('price') ?? '', sort: q.get('sort') ?? 'new',
};
// a category id in ?c= opens that category inside its group
if (groupOf[state.c] && !VIEWS[state.c]) { state.cat = state.c; state.c = groupOf[state.c]!; }
if (!VIEWS[state.c]) state.c = 'all';

function sync() {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(state)) if (v && !(k === 'sort' && v === 'new')) p.set(k, v);
  history.replaceState(null, '', `?${p}`);
}

const pill = (k: string, v: string, label: string, extra = '') =>
  `<button class="chip${(state as Record<string, string>)[k] === v ? ' on' : ''}" data-k="${k}" data-v="${esc(v)}">${extra}${esc(label)}</button>`;

async function render() {
  const doc = await store.snapshot();
  const view = VIEWS[state.c]!;
  const catOf = new Map(doc.products.map(p => [p.id, p.categoryId]));
  const sold = new Map<string, number>();
  for (const o of doc.orders) for (const l of o.lines) sold.set(l.productId, (sold.get(l.productId) ?? 0) + l.qty);
  const base = doc.products.filter(p => p.active && view.test(p, p.categoryId));
  const vs = (p: Product) => doc.variants.filter(v => v.productId === p.id);
  const inCat = base.filter(p => !state.cat || p.categoryId === state.cat);
  const list = inCat.filter(p =>
    (!state.size || vs(p).some(v => v.size === state.size && available(v) > 0))
    && (!state.colour || vs(p).some(v => v.colour === state.colour))
    && (!state.price || PRICES.find(x => x[0] === state.price)![2](unitPrice(p))));
  list.sort((a, b) => state.sort === 'low' ? unitPrice(a) - unitPrice(b)
    : state.sort === 'high' ? unitPrice(b) - unitPrice(a)
    : state.sort === 'best' ? (sold.get(b.id) ?? 0) - (sold.get(a.id) ?? 0)
    : b.addedOn.localeCompare(a.addedOn));

  document.title = `${view.title} · Lanka Threads (demo shop)`;
  $('#title').textContent = state.cat ? doc.categories.find(c => c.id === state.cat)!.name : view.title;
  $('#sub').textContent = view.sub;
  $('#crumbs').innerHTML = `<a href="/">Home</a> / ${state.cat ? `<a href="?c=${state.c}">${esc(view.title)}</a> / ${esc(doc.categories.find(c => c.id === state.cat)!.name)}` : esc(view.title)}`;
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', (a as HTMLElement).dataset.nav === view.nav));

  const cats = [...new Set(base.map(p => catOf.get(p.id)!))];
  const sizes = [...new Set(inCat.flatMap(p => vs(p).map(v => v.size)))].sort((a, b) => sizeRank(a) - sizeRank(b));
  const colours = [...new Set(inCat.flatMap(p => vs(p).map(v => v.colour)))];
  const active = [state.cat, state.size, state.colour, state.price].filter(Boolean).length;
  $('#filters').classList.toggle('open', filtersOpen);
  $('#filters').innerHTML = [
    `<button class="ftoggle" data-ftoggle><span>Filter &amp; sort${active ? ` · ${active}` : ''}</span><em>${list.length} ${list.length === 1 ? 'style' : 'styles'}</em><i>${filtersOpen ? '−' : '+'}</i></button>`,
    cats.length > 1 ? `<div class="fgroup"><span>Type</span>${pill('cat', '', 'All')}${cats.map(c => pill('cat', c, doc.categories.find(x => x.id === c)!.name)).join('')}</div>` : '',
    sizes.length > 1 ? `<div class="fgroup"><span>Size</span>${sizes.map(s => pill('size', s, s)).join('')}</div>` : '',
    colours.length > 1 ? `<div class="fgroup"><span>Colour</span>${colours.map(c => pill('colour', c, c, `<i class="sw" style="background:${swatch(c)}"></i>`)).join('')}</div>` : '',
    `<div class="fgroup"><span>Price</span>${PRICES.map(([k, l]) => pill('price', k, l)).join('')}</div>`,
    `<span class="sp"></span><div class="fgroup"><span>Sort</span>${SORTS.map(([k, l]) => pill('sort', k, l)).join('')}</div>`,
    `<span class="count">${list.length} ${list.length === 1 ? 'style' : 'styles'}</span>`,
  ].join('');
  $('#grid').innerHTML = list.length ? list.map(p => cardHtml(doc, p)).join('')
    : `<div class="empty" style="grid-column:1/-1"><h2>Nothing matches yet</h2><p>Try another size or colour.</p><button class="btn line sm" data-clear>Clear filters</button></div>`;
}

document.addEventListener('click', e => {
  if ((e.target as HTMLElement).closest('[data-ftoggle]')) { filtersOpen = !filtersOpen; render(); return; }
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-k],[data-clear]');
  if (!t) return;
  if (t.dataset.clear !== undefined) Object.assign(state, { cat: '', size: '', colour: '', price: '' });
  else {
    const k = t.dataset.k as keyof typeof state;
    state[k] = state[k] === t.dataset.v && k !== 'sort' ? '' : t.dataset.v!;
    if (k === 'cat') { state.size = ''; state.colour = ''; }
  }
  sync();
  render();
});

boot(VIEWS[state.c]!.nav);
store.subscribe(render);
render();
