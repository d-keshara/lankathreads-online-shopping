// Demo sign-in: pick a role, no password. The owner sees everything; the
// packer sees orders and stock but no money, reports or settings.

import { Icon, type IconName } from '@demo/shell';
import type { StaffSession } from '../session.ts';
import { Brand } from '../parts/Brand.tsx';

export function Login({ onPick }: { onPick: (s: StaffSession) => void }) {
  const row = (icon: IconName, color: string, title: string, note: string, go: () => void) => (
    <button onClick={go}>
      <span className="ri" style={{ background: color }}><Icon name={icon} /></span>
      <span><b>{title}</b><small>{note}</small></span>
      <Icon name="arrow" />
    </button>
  );
  return (
    <div className="login">
      <div className="login-box">
        <Brand dark />
        <h1>Sign in to the shop system</h1>
        <p>A demo of an online shop's back office. Sample data resets every day. Pick a role: no password needed.</p>
        <div className="roles">
          {row('grid', '#2B3A67', 'Owner · Dilini', 'Orders, stock, customers, reports, delivery fees and promo codes',
            () => onPick({ role: 'owner', name: 'Dilini' }))}
          {row('box', '#B5653F', 'Packer · Ruwan', 'Confirm, pack and ship orders, count and restock sizes (no money or reports)',
            () => onPick({ role: 'packer', name: 'Ruwan' }))}
        </div>
        <div className="login-foot">
          <a href="/">Shop website</a><a href="/shop.html?c=new">Place a test order</a><a href="/track.html">Tracking page</a>
        </div>
      </div>
    </div>
  );
}
