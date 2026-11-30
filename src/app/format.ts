import { formatLKR } from '@demo/engine-membership';
import type { MoneyState, OrderStatus, PayMethod } from '@demo/engine-catalogue';

export const lkr = (cents: number) => formatLKR(cents);
/** "131k", "1.62 M" for chart labels. */
export const lkrShort = (cents: number) => {
  const r = cents / 100;
  return r >= 1e6 ? `${(r / 1e6).toFixed(2)} M` : r >= 1000 ? `${Math.round(r / 1000)}k` : String(Math.round(r));
};

export function dateLabel(date: string, withYear = false): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
}

export function longDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`;
}

/** "6:38 pm" today, "Yesterday, 4:10 pm", or "28 Nov, 9:02 am". */
export function when(stamp: string, today: string): string {
  const d = stamp.slice(0, 10);
  const diff = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 86_400_000);
  const t = timeLabel(stamp.slice(11, 16));
  return diff === 0 ? t : diff === 1 ? `Yesterday, ${t}` : `${dateLabel(d)}, ${t}`;
}

export function ago(stamp: string, nowStamp: string): string {
  const min = Math.round((Date.parse(`${nowStamp}:00Z`) - Date.parse(`${stamp}:00Z`)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 60 * 24) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} days ago`;
}

export const methodLabel: Record<PayMethod, string> = { cod: 'Cash on delivery', card: 'Card', lankaqr: 'LankaQR', bank: 'Bank transfer' };

export const statusLabel: Record<OrderStatus, string> = {
  placed: 'New', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled',
};

export const statusTone = (s: OrderStatus): 'paid' | 'due' | 'info' | 'mute' | 'warn' =>
  s === 'delivered' ? 'paid' : s === 'cancelled' ? 'mute' : s === 'placed' ? 'warn' : 'info';

export const moneyLabel: Record<MoneyState, string> = {
  paid: 'Paid', awaiting: 'Waiting for payment', cod_due: 'Cash on delivery', with_courier: 'Cash with courier',
  refunded: 'Refunded', failed: 'Payment failed', none: 'No payment',
};

export const moneyTone = (m: MoneyState): 'paid' | 'due' | 'info' | 'mute' | 'warn' =>
  m === 'paid' ? 'paid' : m === 'awaiting' || m === 'failed' ? 'due' : m === 'with_courier' ? 'info' : m === 'cod_due' ? 'warn' : 'mute';
