// Catalogue and orders: the shapes shared by the shop website, the owner
// system and the database. Money is in cents (LKR x 100); dates and stamps are
// Asia/Colombo wall time, as in the membership engine.

import type { Cents, DateKey, Stamp } from '@demo/engine-membership';

export type { Cents, DateKey, Stamp };

export interface Category {
  id: string;
  name: string; // "Dresses"
  group: 'women' | 'men' | 'batik';
  sort: number;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  categoryId: string;
  description: string;
  fabric: string;
  care: string;
  price: Cents;
  salePrice?: Cents; // set while the item is on sale
  images: string[];
  tags: ('new' | 'bestseller')[];
  addedOn: DateKey;
  active: boolean;
}

export interface Variant {
  id: string;
  productId: string;
  size: string; // "M"
  colour: string; // "Sand"
  sku: string;
  stock: number; // on the shelf, including items held for open orders
  reserved: number; // held for orders not yet shipped
}

export interface CartLine {
  variantId: string;
  qty: number;
}

/** Delivery zones by district; anything not listed uses `other`. */
export interface DeliveryRule {
  zone: 'colombo' | 'other';
  districts: string[]; // districts in this zone
  fee: Cents;
}

export interface Promo {
  code: string; // "ISLAND10"
  percent: number; // 10 = 10% off
  minSubtotal: Cents;
  active: boolean;
  until?: DateKey;
}

export interface ShopSettings {
  delivery: DeliveryRule[];
  otherFee: Cents; // districts not in any rule
  freeOver: Cents; // free delivery from this subtotal (after discounts)
  codLimit: Cents; // cash on delivery up to this total
  lowStockAt: number; // "Only 2 left" at this many or fewer
  exchangeDays: number; // days after delivery to ask for an exchange
  promos: Promo[];
}

export type PayMethod = 'cod' | 'card' | 'lankaqr' | 'bank';
export type OrderStatus = 'placed' | 'confirmed' | 'packed' | 'shipped' | 'delivered' | 'cancelled';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export interface OrderLine {
  variantId: string;
  productId: string;
  name: string; // copied at order time, so later edits don't change old orders
  size: string;
  colour: string;
  qty: number;
  unitPrice: Cents; // price paid per item (sale price if on sale)
  listPrice: Cents;
}

export interface TimelineEntry {
  status: OrderStatus | 'paid' | 'cod_settled' | 'return_requested' | 'return_closed';
  at: Stamp;
  by: string; // "Customer", "Owner", "Courier"
  note?: string;
}

export interface Customer {
  name: string;
  phone: string;
  email?: string;
  address: string;
  city: string;
  district: string;
}

export interface Order {
  id: string;
  orderNo: string; // "LT-1042"
  placedAt: Stamp;
  customer: Customer;
  lines: OrderLine[];
  subtotal: Cents; // sum of unit prices x qty
  discount: Cents; // promo code
  promoCode?: string;
  delivery: Cents;
  total: Cents;
  method: PayMethod;
  payment: PaymentStatus;
  paidAt?: Stamp;
  paymentRef?: string; // gateway reference or bank slip
  codSettledAt?: Stamp; // courier handed the COD cash over
  status: OrderStatus;
  courier?: string;
  trackingNo?: string;
  timeline: TimelineEntry[];
  note?: string;
}

export type ReturnType = 'exchange' | 'refund';
export type ReturnStatus = 'requested' | 'approved' | 'received' | 'closed' | 'rejected';

export interface ReturnLine {
  variantId: string; // the item coming back
  qty: number;
  swapTo?: string; // exchange: the variant to send instead
}

export interface ReturnRequest {
  id: string;
  orderId: string;
  requestedAt: Stamp;
  type: ReturnType;
  reason: string;
  lines: ReturnLine[];
  status: ReturnStatus;
  refund?: Cents;
}

export type StockReason = 'sale' | 'cancel' | 'restock' | 'adjust' | 'return' | 'exchange';

export interface StockMove {
  variantId: string;
  qty: number; // + adds to the shelf, - takes away
  reason: StockReason;
  at: Stamp;
  by: string;
  ref?: string; // order or return id
}

export interface Catalogue {
  categories: Category[];
  products: Product[];
  variants: Variant[];
}
