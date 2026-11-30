// Message templates for every membership app. In the demo the text goes to
// an outbox shown as a WhatsApp preview; for a real client the same text is
// sent as a WhatsApp utility template (SMS as fallback). Keep reminders free
// of offers so Meta prices them as utility, not marketing.

import { formatLKR, monthLabel, type Cents, type Period } from '@demo/engine-membership';

export type Channel = 'whatsapp' | 'sms' | 'email';
export type Template = 'fee_reminder' | 'receipt' | 'welcome' | 'application_received' | 'results' | 'class_notice';

export interface Message {
  id: string;
  studentId?: string;
  memberId?: string; // gym and club apps
  channel: Channel;
  template: Template | GymTemplate | ShopTemplate;
  orderId?: string; // shop apps
  to: string;
  body: string;
  at: string;
  status: 'sent' | 'queued' | 'failed';
}

export interface Brand {
  name: string; // "Pulse Institute"
  short: string; // "Pulse"
  site: string; // "pulse.oreveon.com"
  phone: string;
}

const months = (periods: Period[]) => {
  const names = periods.map(p => monthLabel(p));
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '';
};

const first = (name: string) => name.split(' ')[0] ?? name;

export const templates = {
  fee_reminder: (b: Brand, v: { name: string; indexNo: string; lines: { subject: string; periods: Period[]; amount: Cents }[] }) => {
    const total = v.lines.reduce((t, l) => t + l.amount, 0);
    const what = v.lines.map(l => `${l.subject} (${months(l.periods)})`).join('; ');
    return `Hi ${first(v.name)}, your ${b.short} class fees for ${what} are due: ${formatLKR(total)}. `
      + `Pay at the office or online: ${b.site}/pay/${v.indexNo}`;
  },
  receipt: (b: Brand, v: { name: string; receiptNo: string; amount: Cents; method: string; items: string[] }) =>
    `${b.name}: payment received, thank you ${first(v.name)}. ${formatLKR(v.amount)} by ${v.method}. `
    + `Receipt ${v.receiptNo} for ${v.items.join(', ')}.`,
  welcome: (b: Brand, v: { name: string; indexNo: string; classes: string[] }) =>
    `Welcome to ${b.name}, ${first(v.name)}! Your index number is ${v.indexNo}. Classes: ${v.classes.join(', ')}. `
    + `Log in to see fees, lessons and results: ${b.site}/app`,
  application_received: (b: Brand, v: { name: string }) =>
    `${b.name}: we received the application for ${v.name}. The office will call you within one working day.`,
  results: (b: Brand, v: { name: string; exam: string; marks: number; max: number; rank: number }) =>
    `${b.short} results: ${first(v.name)} scored ${v.marks}/${v.max} in ${v.exam} (rank ${v.rank}). Details: ${b.site}/app`,
  class_notice: (b: Brand, v: { klass: string; text: string }) => `${b.short} · ${v.klass}: ${v.text}`,
} satisfies Record<Template, (b: Brand, v: never) => string>;

export type GymTemplate =
  | 'gym_welcome' | 'gym_receipt' | 'renewal_due' | 'expired' | 'freeze_confirmed'
  | 'class_booked' | 'pt_reminder' | 'join_received';

// Gym and club messages. Same rule as above: reminders carry no offers so
// they stay utility messages.
export const gymTemplates = {
  gym_welcome: (b: Brand, v: { name: string; memberNo: string; plan: string; until: string }) =>
    `Welcome to ${b.name}, ${first(v.name)}! Member no. ${v.memberNo}, ${v.plan} until ${v.until}. `
    + `Show the QR in the app at the door: ${b.site}/app`,
  gym_receipt: (b: Brand, v: { name: string; receiptNo: string; amount: Cents; method: string; items: string[] }) =>
    `${b.name}: payment received, thank you ${first(v.name)}. ${formatLKR(v.amount)} by ${v.method}. `
    + `Receipt ${v.receiptNo} for ${v.items.join(', ')}.`,
  renewal_due: (b: Brand, v: { name: string; memberNo: string; plan: string; until: string; days: number }) =>
    `Hi ${first(v.name)}, your ${b.short} ${v.plan} membership ends on ${v.until}`
    + `${v.days > 0 ? ` (in ${v.days} day${v.days === 1 ? '' : 's'})` : ' (today)'}. Renew at the desk or online: ${b.site}/pay/${v.memberNo}`,
  expired: (b: Brand, v: { name: string; memberNo: string; on: string }) =>
    `Hi ${first(v.name)}, your ${b.short} membership ended on ${v.on}. Renew at the desk or online: ${b.site}/pay/${v.memberNo}`,
  freeze_confirmed: (b: Brand, v: { name: string; from: string; to: string; until: string }) =>
    `${b.short}: your membership is frozen from ${v.from} to ${v.to}. New expiry date: ${v.until}.`,
  class_booked: (b: Brand, v: { name: string; klass: string; when: string }) =>
    `${b.short}: ${first(v.name)}, you're booked for ${v.klass} on ${v.when}. Cancel in the app at least 2 hours before.`,
  pt_reminder: (b: Brand, v: { name: string; trainer: string; when: string }) =>
    `${b.short}: reminder, ${first(v.name)}, personal training with ${v.trainer} on ${v.when}.`,
  join_received: (b: Brand, v: { name: string }) =>
    `${b.name}: thank you ${first(v.name)}, we received your sign-up. Visit the front desk with your NIC to start.`,
} satisfies Record<GymTemplate, (b: Brand, v: never) => string>;

export type ShopTemplate =
  | 'order_placed' | 'order_paid' | 'order_shipped' | 'order_delivered' | 'order_cancelled'
  | 'bank_reminder' | 'exchange_approved';

// Shop order updates. Each one links to the tracking page so the customer
// never has to ask "where is my parcel?".
export const shopTemplates = {
  order_placed: (b: Brand, v: { name: string; orderNo: string; total: Cents; method: string }) =>
    `${b.name}: thank you ${first(v.name)}! Order ${v.orderNo} for ${formatLKR(v.total)} (${v.method}) is in. `
    + `We pack it within one working day. Track it: ${b.site}/track/${v.orderNo}`,
  order_paid: (b: Brand, v: { name: string; orderNo: string; total: Cents }) =>
    `${b.name}: payment of ${formatLKR(v.total)} received for order ${v.orderNo}. Thank you, ${first(v.name)}.`,
  order_shipped: (b: Brand, v: { name: string; orderNo: string; courier: string; trackingNo: string; cod?: Cents }) =>
    `${b.short}: order ${v.orderNo} is on its way with ${v.courier} (tracking ${v.trackingNo}). `
    + (v.cod ? `Please keep ${formatLKR(v.cod)} ready for the rider. ` : '')
    + `Usually 1-3 working days. ${b.site}/track/${v.orderNo}`,
  order_delivered: (b: Brand, v: { name: string; orderNo: string; days: number }) =>
    `${b.short}: order ${v.orderNo} was delivered. Wrong size? Exchange within ${v.days} days, unworn with tags: ${b.site}/track/${v.orderNo}`,
  order_cancelled: (b: Brand, v: { name: string; orderNo: string; refund?: Cents }) =>
    `${b.name}: order ${v.orderNo} was cancelled.`
    + (v.refund ? ` Your ${formatLKR(v.refund)} goes back to your card in 5-7 working days.` : ''),
  bank_reminder: (b: Brand, v: { name: string; orderNo: string; total: Cents }) =>
    `Hi ${first(v.name)}, order ${v.orderNo} (${formatLKR(v.total)}) is waiting for your bank transfer. `
    + `Send the slip here or upload it: ${b.site}/track/${v.orderNo}`,
  exchange_approved: (b: Brand, v: { name: string; orderNo: string; items: string[] }) =>
    `${b.short}: your exchange for order ${v.orderNo} is approved (${v.items.join(', ')}). `
    + 'Hand the parcel to our courier; the new size goes out the same day we receive it.',
} satisfies Record<ShopTemplate, (b: Brand, v: never) => string>;

/** Sri Lankan mobile numbers as +94 7X XXX XXXX for the WhatsApp API. */
export function toE164(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.startsWith('94')) return `+${d}`;
  if (d.startsWith('0')) return `+94${d.slice(1)}`;
  return `+94${d}`;
}

/** Characters per SMS part: 160 for plain text, 70 when Sinhala/Tamil (Unicode) is used. */
export function smsParts(body: string): number {
  // eslint-disable-next-line no-control-regex
  const unicode = /[^\x00-\x7F]/.test(body);
  const size = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  return body.length <= size ? 1 : Math.ceil(body.length / multi);
}
