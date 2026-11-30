// One price calculation for the bag, the checkout and the owner's order view,
// so the three always show the same totals.
//
// Order of steps: sale price per item, then the promo code (full-price items
// only, sale items are already reduced), then delivery by district, which is
// free once the bag passes the free-delivery amount.

import type { Cents, CartLine, Catalogue, DateKey, PayMethod, Product, Promo, ShopSettings, Variant } from './types.ts';
import { mergeLines } from './stock.ts';

export const unitPrice = (p: Product): Cents =>
  p.salePrice !== undefined && p.salePrice < p.price ? p.salePrice : p.price;

export const onSale = (p: Product) => unitPrice(p) < p.price;

export const salePercent = (p: Product) => (onSale(p) ? Math.round((1 - unitPrice(p) / p.price) * 100) : 0);

/** Delivery fee for a district, before the free-delivery check. */
export function zoneFee(district: string, settings: ShopSettings): Cents {
  const d = district.trim().toLowerCase();
  const rule = settings.delivery.find(r => r.districts.some(x => x.toLowerCase() === d));
  return rule ? rule.fee : settings.otherFee;
}

export interface QuoteLine {
  variant: Variant;
  product: Product;
  qty: number;
  unit: Cents;
  list: Cents;
  total: Cents;
}

export type PromoResult =
  | { ok: true; promo: Promo; discount: Cents }
  | { ok: false; reason: string };

export interface Quote {
  lines: QuoteLine[];
  count: number; // items in the bag
  subtotal: Cents;
  saleSaving: Cents; // shown as "You save" on the bag
  promo?: PromoResult;
  discount: Cents;
  delivery: Cents | null; // null until a district is chosen
  freeDelivery: boolean;
  freeDeliveryGap: Cents; // "LKR 1,600 more for free delivery"
  total: Cents;
  codAllowed: boolean;
}

const RUPEE = 100;

export function checkPromo(code: string, fullPrice: Cents, subtotal: Cents, settings: ShopSettings, today: DateKey): PromoResult {
  const promo = settings.promos.find(p => p.code.toLowerCase() === code.trim().toLowerCase());
  if (!promo || !promo.active || (promo.until && promo.until < today)) return { ok: false, reason: 'This code is not valid' };
  if (subtotal < promo.minSubtotal) return { ok: false, reason: `For orders over ${promo.minSubtotal / RUPEE} rupees` };
  if (fullPrice === 0) return { ok: false, reason: 'Sale items are already reduced' };
  return { ok: true, promo, discount: Math.round((fullPrice * promo.percent) / 100 / RUPEE) * RUPEE };
}

export function quote(cart: CartLine[], catalogue: Pick<Catalogue, 'products' | 'variants'>, settings: ShopSettings,
  opts: { today: DateKey; promoCode?: string; district?: string }): Quote {
  const products = new Map(catalogue.products.map(p => [p.id, p]));
  const variants = new Map(catalogue.variants.map(v => [v.id, v]));
  const lines: QuoteLine[] = [];
  for (const l of mergeLines(cart)) {
    const variant = variants.get(l.variantId);
    const product = variant && products.get(variant.productId);
    if (!variant || !product || !product.active) continue; // removed from the shop since it was added
    const unit = unitPrice(product);
    lines.push({ variant, product, qty: l.qty, unit, list: product.price, total: unit * l.qty });
  }
  const subtotal = lines.reduce((t, l) => t + l.total, 0);
  const saleSaving = lines.reduce((t, l) => t + (l.list - l.unit) * l.qty, 0);
  const fullPrice = lines.filter(l => l.unit === l.list).reduce((t, l) => t + l.total, 0);
  const promo = opts.promoCode?.trim() ? checkPromo(opts.promoCode, fullPrice, subtotal, settings, opts.today) : undefined;
  const discount = promo?.ok ? promo.discount : 0;
  const goods = subtotal - discount;
  const freeDelivery = lines.length > 0 && goods >= settings.freeOver;
  const delivery = !lines.length ? 0 : freeDelivery ? 0 : opts.district ? zoneFee(opts.district, settings) : null;
  const total = goods + (delivery ?? 0);
  return {
    lines, count: lines.reduce((t, l) => t + l.qty, 0), subtotal, saleSaving, promo, discount,
    delivery, freeDelivery, freeDeliveryGap: freeDelivery ? 0 : Math.max(0, settings.freeOver - goods),
    total, codAllowed: total <= settings.codLimit,
  };
}

/** Why a payment method can't be used for this quote, or null if it can. */
export function methodBlock(method: PayMethod, q: Quote, settings: ShopSettings): string | null {
  if (method === 'cod' && !q.codAllowed) return `Cash on delivery is for orders up to ${settings.codLimit / RUPEE} rupees`;
  return null;
}
