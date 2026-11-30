// Shared read model for every screen: the store snapshot plus lookups most
// pages need. Rebuilt on every store change, so screens stay live across tabs
// (an order placed on the shop shows up here at once).

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { ShopDoc } from '@demo/data';
import { colomboNow } from '@demo/engine-membership';
import {
  customers, lowStock, todayKpis,
  type Category, type CustomerSummary, type Order, type Product, type TodayKpis, type Variant,
} from '@demo/engine-catalogue';
import { useSnapshot } from '@demo/shell';
import { store } from '../data/store.ts';

export interface Model {
  doc: ShopDoc;
  today: string;
  time: string;
  now: string;
  productById: Map<string, Product>;
  variantById: Map<string, Variant>;
  catById: Map<string, Category>;
  orderById: Map<string, Order>;
  kpis: TodayKpis;
  newest: Order[];
  customers: CustomerSummary[];
  low: Variant[];
  thumb: (productId: string) => string;
}

const Ctx = createContext<Model | null>(null);
const load = () => store.snapshot();
const subscribe = (fn: () => void) => store.subscribe(fn);

export function ModelProvider({ children, fallback }: { children: ReactNode; fallback?: ReactNode }) {
  const doc = useSnapshot(load, subscribe);
  const model = useMemo(() => (doc ? build(doc) : null), [doc]);
  if (!model) return <>{fallback}</>;
  return <Ctx.Provider value={model}>{children}</Ctx.Provider>;
}

export function useModel(): Model {
  const m = useContext(Ctx);
  if (!m) throw new Error('ModelProvider missing');
  return m;
}

function build(doc: ShopDoc): Model {
  const now = colomboNow();
  const productById = new Map(doc.products.map(p => [p.id, p]));
  return {
    doc, today: now.date, time: now.time, now: now.stamp,
    productById,
    variantById: new Map(doc.variants.map(v => [v.id, v])),
    catById: new Map(doc.categories.map(c => [c.id, c])),
    orderById: new Map(doc.orders.map(o => [o.id, o])),
    kpis: todayKpis(doc.orders, now.date),
    newest: [...doc.orders].sort((a, b) => b.placedAt.localeCompare(a.placedAt)),
    customers: customers(doc.orders),
    low: lowStock(doc.variants, doc.settings),
    thumb: id => `/${productById.get(id)?.images[0] ?? ''}`,
  };
}
