// Stock per size and colour. `stock` is what is on the shelf; `reserved` is
// the part of it held for orders that have not shipped yet. Placing an order
// reserves, cancelling releases, shipping takes it off the shelf. Nothing here
// mutates: every function returns new variant rows.

import type { CartLine, ShopSettings, Variant } from './types.ts';

export const available = (v: Variant): number => Math.max(0, v.stock - v.reserved);

export type StockLevel = 'out' | 'low' | 'ok';

export function stockLevel(v: Variant, settings: Pick<ShopSettings, 'lowStockAt'>): StockLevel {
  const n = available(v);
  return n === 0 ? 'out' : n <= settings.lowStockAt ? 'low' : 'ok';
}

export interface Shortage {
  variantId: string;
  wanted: number;
  available: number;
}

/** Merges duplicate lines (the same size added twice) and drops empty ones. */
export function mergeLines(lines: CartLine[]): CartLine[] {
  const qty = new Map<string, number>();
  for (const l of lines) if (l.qty > 0) qty.set(l.variantId, (qty.get(l.variantId) ?? 0) + Math.floor(l.qty));
  return [...qty].map(([variantId, n]) => ({ variantId, qty: n }));
}

export function shortages(lines: CartLine[], variants: Variant[]): Shortage[] {
  const byId = new Map(variants.map(v => [v.id, v]));
  return mergeLines(lines).flatMap(l => {
    const v = byId.get(l.variantId);
    const have = v ? available(v) : 0;
    return l.qty > have ? [{ variantId: l.variantId, wanted: l.qty, available: have }] : [];
  });
}

const change = (variants: Variant[], lines: CartLine[], fn: (v: Variant, qty: number) => Variant): Variant[] => {
  const qty = new Map(mergeLines(lines).map(l => [l.variantId, l.qty]));
  return variants.map(v => (qty.has(v.id) ? fn(v, qty.get(v.id)!) : v));
};

/** Holds stock for a new order. All or nothing: any shortage leaves stock untouched. */
export function reserve(variants: Variant[], lines: CartLine[]): { variants: Variant[]; shortages: Shortage[] } {
  const short = shortages(lines, variants);
  if (short.length) return { variants, shortages: short };
  return { variants: change(variants, lines, (v, n) => ({ ...v, reserved: v.reserved + n })), shortages: [] };
}

/** Lets go of held stock (order cancelled before shipping). */
export const release = (variants: Variant[], lines: CartLine[]): Variant[] =>
  change(variants, lines, (v, n) => ({ ...v, reserved: Math.max(0, v.reserved - n) }));

/** Shipped: the held items leave the shelf. */
export const ship = (variants: Variant[], lines: CartLine[]): Variant[] =>
  change(variants, lines, (v, n) => ({ ...v, stock: Math.max(0, v.stock - n), reserved: Math.max(0, v.reserved - n) }));

/** New stock arrived, or a returned item went back on the shelf. */
export const restock = (variants: Variant[], lines: CartLine[]): Variant[] =>
  change(variants, lines, (v, n) => ({ ...v, stock: v.stock + n }));

/** Stock count after a shelf check. It can't go below what open orders hold. */
export function setCount(variants: Variant[], variantId: string, count: number): Variant[] {
  const v = variants.find(x => x.id === variantId);
  if (!v) throw new Error('Size not found');
  if (!Number.isInteger(count) || count < 0) throw new Error('Count must be a whole number');
  if (count < v.reserved) throw new Error(`${v.reserved} are held for open orders`);
  return variants.map(x => (x.id === variantId ? { ...x, stock: count } : x));
}

export interface ProductStock {
  available: number;
  sizes: { size: string; available: number }[]; // for one colour, in size order
  colours: string[];
  soldOut: boolean;
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free'];
export const sizeRank = (s: string) => {
  const i = SIZE_ORDER.indexOf(s);
  return i < 0 ? 99 : i;
};

/** What the product page needs: colours on offer and sizes left in one colour. */
export function productStock(productId: string, variants: Variant[], colour?: string): ProductStock {
  const mine = variants.filter(v => v.productId === productId);
  const colours = [...new Set(mine.map(v => v.colour))];
  const pick = colour ?? colours[0];
  const sizes = mine.filter(v => v.colour === pick)
    .sort((a, b) => sizeRank(a.size) - sizeRank(b.size))
    .map(v => ({ size: v.size, available: available(v) }));
  const total = mine.reduce((t, v) => t + available(v), 0);
  return { available: total, sizes, colours, soldOut: total === 0 };
}

export function lowStock(variants: Variant[], settings: Pick<ShopSettings, 'lowStockAt'>): Variant[] {
  return variants.filter(v => stockLevel(v, settings) !== 'ok')
    .sort((a, b) => available(a) - available(b) || a.sku.localeCompare(b.sku));
}
