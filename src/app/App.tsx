import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Empty, Page, Shell, ToastProvider, useHashRoute, useToast, type NavItem } from '@demo/shell';
import type { Order } from '@demo/engine-catalogue';
import { store } from '../data/store.ts';
import { ModelProvider, useModel } from './model.tsx';
import { readSession, writeSession, type StaffSession } from './session.ts';
import { Brand } from './parts/Brand.tsx';
import { DemoBar } from './parts/DemoBar.tsx';
import { OrderDrawer, ShipDialog } from './parts/orders.tsx';
import { Login } from './pages/Login.tsx';
import { Today } from './pages/Today.tsx';
import { Orders } from './pages/Orders.tsx';
import { Products } from './pages/Products.tsx';
import { Customers } from './pages/Customers.tsx';
import { Reports } from './pages/Reports.tsx';
import { Messages } from './pages/Messages.tsx';
import { Settings } from './pages/Settings.tsx';

export function App() {
  return (
    <ToastProvider>
      <ModelProvider fallback={<div className="boot"><Brand dark /></div>}>
        <Staff />
      </ModelProvider>
    </ToastProvider>
  );
}

/** A soft two-note chime for a new order (Web Audio, no file to load). */
function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.16);
      g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + i * 0.16 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.16 + 0.35);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i * 0.16); o.stop(ctx.currentTime + i * 0.16 + 0.4);
    });
  } catch { /* no audio */ }
}

/** Phones get the bottom bar, so the nav uses one short word per item there. */
const phoneQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 900px)') : null;
function useNarrow() {
  return useSyncExternalStore(
    fn => { phoneQuery?.addEventListener('change', fn); return () => phoneQuery?.removeEventListener('change', fn); },
    () => !!phoneQuery?.matches,
  );
}

function Staff() {
  const m = useModel();
  const toast = useToast();
  const [route, go] = useHashRoute('/today');
  const [session, setSession] = useState<StaffSession | null>(readSession);
  const [latest, setLatest] = useState<string | null>(null);
  const [ship, setShip] = useState<Order | null>(null);
  const page = route[0] ?? 'today';
  const owner = session?.role === 'owner';
  const actor = session ? (owner ? `${session.name} (owner)` : `${session.name} (packer)`) : 'Owner';
  const mref = useRef(m);
  mref.current = m;

  useEffect(() => { if (!route[0]) go('/today'); }, [route, go]);
  // an order from the shop page (another tab) or the checkout's "see it here" link
  useEffect(() => {
    if (page === 'orders' && route[1] && mref.current.orderById.has(route[1]) && mref.current.orderById.get(route[1])!.placedAt.startsWith(mref.current.today)) setLatest(route[1]);
  }, [page, route]);
  useEffect(() => store.subscribe(e => {
    if (e.type !== 'order' || !e.id) return;
    setLatest(e.id);
    chime();
    toast(`New order received · ${String(e.orderNo ?? '')}`);
  }), [toast]);

  const openOrder = (id: string) => go(`/${page === 'today' ? 'today' : 'orders'}/${id}`);
  const drawerId = route[1] && m.orderById.has(route[1]) ? route[1] : null;
  const k = m.kpis;

  const narrow = useNarrow();
  const L = (long: string, short: string) => (narrow ? short : long);
  const nav: NavItem[] = [
    { id: 'today', label: 'Today', icon: 'today' },
    { id: 'orders', label: 'Orders', icon: 'bag', badge: k.toConfirm + k.toPack },
    { id: 'products', label: L('Products & stock', 'Stock'), icon: 'tag', badge: m.low.filter(v => v.stock - v.reserved === 0).length },
    ...(owner ? [{ id: 'customers', label: L('Customers', 'People'), icon: 'students' as const }, { id: 'reports', label: 'Reports', icon: 'reports' as const }] : []),
    { id: 'messages', label: L('Messages', 'Inbox'), icon: 'messages' as const },
    ...(owner ? [{ id: 'settings', label: 'Settings', icon: 'settings' as const }] : []),
  ];

  if (!session) return <Login onPick={s => { writeSession(s); setSession(s); if (!route[0]) go('/today'); }} />;

  const onShip = (o: Order) => setShip(o);
  let body;
  switch (page) {
    case 'today': body = <Today owner={owner} actor={actor} latest={latest} openOrder={openOrder} onShip={onShip} go={go} />; break;
    case 'orders': body = <Orders actor={actor} openOrder={id => go(`/orders/${id}`)} onShip={onShip} />; break;
    case 'products': body = <Products owner={owner} actor={actor} start={route[1]} />; break;
    case 'customers': body = owner ? <Customers openOrder={id => go(`/orders/${id}`)} /> : <OwnerOnly title="Customers" />; break;
    case 'reports': body = owner ? <Reports /> : <OwnerOnly title="Reports" />; break;
    case 'messages': body = <Messages openOrder={id => go(`/orders/${id}`)} />; break;
    case 'settings': body = owner ? <Settings actor={actor} /> : <OwnerOnly title="Settings" />; break;
    default: body = <Today owner={owner} actor={actor} latest={latest} openOrder={openOrder} onShip={onShip} go={go} />;
  }

  return (
    <Shell
      brand={<Brand />}
      nav={nav}
      active={page}
      onNavigate={id => go(`/${id}`)}
      user={owner
        ? { name: session.name, role: 'Owner · demo', initials: 'DS', color: '#B5653F' }
        : { name: session.name, role: 'Packer · demo', initials: 'RU', color: '#2A8597' }}
      onLogout={() => { writeSession(null); setSession(null); go('/today'); }}
      banner={<DemoBar onLogout={() => { writeSession(null); setSession(null); go('/today'); }} who={`${session.name} · ${owner ? 'Owner' : 'Packer'}`} />}
    >
      {body}
      {drawerId && (page === 'orders' || page === 'today') && <OrderDrawer orderId={drawerId} actor={actor} onClose={() => go(`/${page}`)} onShip={onShip} />}
      {ship && <ShipDialog order={ship} actor={actor} onClose={() => setShip(null)} />}
    </Shell>
  );
}

function OwnerOnly({ title }: { title: string }) {
  return (
    <Page title={title}>
      <Empty icon="settings">Only the owner can open {title.toLowerCase()}. Sign out and choose Owner to see it.</Empty>
    </Page>
  );
}
