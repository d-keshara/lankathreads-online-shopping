// Lanka Threads: brand, shop rules and the catalogue. Contact details are demo
// placeholders shared with the other Oreveon demos. Prices are in LKR.

import type { ShopConfig } from '@demo/data';
import { rupees } from '@demo/engine-membership';
import type { Category } from '@demo/engine-catalogue';

export const STORE_KEY = 'threads.demo';
export const STORE_VERSION = 1;

export const shop: ShopConfig = {
  brand: { name: 'Lanka Threads', short: 'Lanka Threads', site: 'threads.oreveon.com', phone: '070 000 0000' },
  address: 'No. 00 Demo Road, New Town, Anuradhapura',
  hours: 'Orders online any time; studio open Mon-Sat 9 am - 6 pm',
  delivery: [{ zone: 'colombo', districts: ['Colombo', 'Gampaha'], fee: rupees(350) }],
  otherFee: rupees(450),
  freeOver: rupees(12000),
  codLimit: rupees(20000),
  lowStockAt: 2,
  exchangeDays: 7,
  promos: [{ code: 'ISLAND10', percent: 10, minSubtotal: rupees(8000), active: true }],
  couriers: ['Island Express', 'QuickDrop'],
  bank: { name: 'Demo Bank', account: '000 000 0000', branch: 'Anuradhapura', holder: 'Lanka Threads (Pvt) Ltd' },
};

export const contact = {
  phone: '025 000 0000',
  whatsapp: '070 000 0000',
  whatsappIntl: '94700000000',
  maker: { name: 'D. Kezara', site: 'https://www.oreveon.com' },
};

/** All 25 districts, for the checkout picker and delivery fees. */
export const DISTRICTS = [
  'Colombo', 'Gampaha', 'Kalutara', 'Kandy', 'Matale', 'Nuwara Eliya', 'Galle', 'Matara', 'Hambantota', 'Jaffna',
  'Kilinochchi', 'Mannar', 'Vavuniya', 'Mullaitivu', 'Batticaloa', 'Ampara', 'Trincomalee', 'Kurunegala', 'Puttalam',
  'Anuradhapura', 'Polonnaruwa', 'Badulla', 'Monaragala', 'Ratnapura', 'Kegalle',
];

export const categories: Category[] = [
  { id: 'dresses', name: 'Dresses', group: 'women', sort: 1 },
  { id: 'tops', name: 'Tops', group: 'women', sort: 2 },
  { id: 'sets', name: 'Co-ord sets', group: 'women', sort: 3 },
  { id: 'shirts', name: 'Shirts', group: 'men', sort: 4 },
  { id: 'tees', name: 'Tees & shorts', group: 'men', sort: 5 },
  { id: 'batik', name: 'Batik', group: 'batik', sort: 6 },
];

export const WOMEN = ['XS', 'S', 'M', 'L', 'XL'];
export const MEN = ['S', 'M', 'L', 'XL', 'XXL'];
export const FREE = ['Free'];

/** Colour swatches shown on the product page. */
export const COLOURS: Record<string, string> = {
  Butter: '#F1E3A6', Sky: '#A9C2DC', Shell: '#F3E6E1', Ivory: '#F4EFE2', White: '#FAFAF7', Black: '#1F1E1C',
  Rust: '#C4552E', Sage: '#A9B89A', Stone: '#9A968E', Terracotta: '#C0603F', Clay: '#B87158', Olive: '#6F7447',
  Sand: '#D8C7A8', Teal: '#2F5B57', Mustard: '#C08A2E', Blush: '#D9AFA8', Natural: '#DCD3C4', Navy: '#26324A',
  Cream: '#F2EBDD', Wine: '#7A2A2E', Indigo: '#2B3A67', 'Blue floral': '#3F5A7A', Jade: '#5FA48C',
};

const LINEN = { fabric: '100% linen, pre-washed', care: 'Cool machine wash, line dry in shade, warm iron while damp' };
const COTTON = { fabric: '100% cotton', care: 'Machine wash 30°C, do not tumble dry' };
const BATIK = { fabric: 'Hand-waxed and dyed cotton, made in small batches', care: 'Hand wash cold on its own; colours soften with time' };

export interface CatalogueItem {
  id: string;
  name: string;
  categoryId: string;
  price: number; // LKR
  sale?: number; // LKR
  colours: string[];
  sizes: string[];
  images: string[];
  tags: ('new' | 'bestseller')[];
  description: string;
  fabric: string;
  care: string;
  addedDaysAgo: number;
}

export const catalogue: CatalogueItem[] = [
  { id: 'mirissa-sun-dress', name: 'Mirissa sun dress', categoryId: 'dresses', price: 8900, colours: ['Butter'], sizes: WOMEN, images: ['sun-dress'], tags: ['new'], addedDaysAgo: 6,
    description: 'Flutter sleeves, a square neck and a loose waist tie. Made for long beach afternoons and cooler evenings.', ...LINEN },
  { id: 'kalpitiya-strappy-midi', name: 'Kalpitiya strappy midi', categoryId: 'dresses', price: 9500, colours: ['Sky'], sizes: WOMEN, images: ['strappy-midi'], tags: ['new'], addedDaysAgo: 9,
    description: 'Thin tie straps and a smocked lace bodice over a full midi skirt.', ...LINEN },
  { id: 'ahangama-flutter-dress', name: 'Ahangama flutter dress', categoryId: 'dresses', price: 10500, colours: ['Shell', 'Butter'], sizes: WOMEN, images: ['flutter-dress'], tags: ['bestseller'], addedDaysAgo: 70,
    description: 'Ruffled shoulders and a tiered hem in a soft shell pink. Fully lined to the knee.', ...LINEN },
  { id: 'weligama-slip-dress', name: 'Weligama slip dress', categoryId: 'dresses', price: 7900, sale: 5900, colours: ['Ivory'], sizes: WOMEN, images: ['slip-dress'], tags: [], addedDaysAgo: 120,
    description: 'A loose ivory slip dress with a scoop neck. Wear it alone or over a swimsuit.', ...COTTON },
  { id: 'galle-fort-day-dress', name: 'Galle Fort day dress', categoryId: 'dresses', price: 8500, colours: ['White'], sizes: WOMEN, images: ['day-dress'], tags: ['bestseller'], addedDaysAgo: 95,
    description: 'Sleeveless, fitted at the waist with a soft gathered skirt and side pockets.', ...COTTON },
  { id: 'pettah-polka-dress', name: 'Pettah polka tea dress', categoryId: 'dresses', price: 6900, sale: 4900, colours: ['Black'], sizes: WOMEN, images: ['polka-dress'], tags: [], addedDaysAgo: 140,
    description: 'Long sleeves, a tiered skirt and a small white dot. Light enough for an evening out in Colombo.', fabric: 'Viscose crepe', care: 'Hand wash cold, hang to dry' },
  { id: 'polka-dot-blouse', name: 'Polka dot blouse', categoryId: 'tops', price: 4900, colours: ['Rust'], sizes: WOMEN, images: ['polka-blouse'], tags: [], addedDaysAgo: 60,
    description: 'Short frilled sleeves and a band collar in burnt orange with a white dot.', fabric: 'Viscose', care: 'Hand wash cold, hang to dry' },
  { id: 'bentota-linen-vest', name: 'Bentota linen vest', categoryId: 'tops', price: 3900, colours: ['Ivory', 'Sage'], sizes: WOMEN, images: ['linen-vest', 'linen-vest-2'], tags: ['bestseller'], addedDaysAgo: 80,
    description: 'A cropped button-front vest with a wide neck. Pairs with the co-ord trousers.', ...LINEN },
  { id: 'relaxed-v-tee', name: 'Relaxed V-neck tee', categoryId: 'tops', price: 2900, colours: ['White', 'Black'], sizes: WOMEN, images: ['v-tee'], tags: [], addedDaysAgo: 110,
    description: 'A soft, slightly boxy V-neck in heavy jersey that keeps its shape wash after wash.', ...COTTON },
  { id: 'ribbed-crew-tee', name: 'Ribbed crew tee', categoryId: 'tops', price: 3500, colours: ['Stone', 'Sage', 'Terracotta'], sizes: WOMEN, images: ['crew-tee'], tags: ['new'], addedDaysAgo: 12,
    description: 'Fine rib, short sleeves and a close fit. Three earth colours.', ...COTTON },
  { id: 'linen-co-ord', name: 'Linen co-ord set', categoryId: 'sets', price: 11500, colours: ['Clay', 'Olive', 'Sand'], sizes: WOMEN, images: ['co-ord'], tags: ['new', 'bestseller'], addedDaysAgo: 18,
    description: 'A boxy short-sleeve shirt and wide drawstring trousers, sold as a set.', ...LINEN },
  { id: 'everyday-linen-shirt', name: 'Everyday linen shirt', categoryId: 'shirts', price: 6500, colours: ['Teal', 'Mustard', 'Sage', 'Sky', 'Blush'], sizes: MEN, images: ['linen-shirt', 'linen-shirt-range'], tags: ['bestseller'], addedDaysAgo: 150,
    description: 'Our most-ordered shirt: a relaxed collar, coconut-shell buttons and a chest pocket. Five colours.', ...LINEN },
  { id: 'hikkaduwa-white-shirt', name: 'Hikkaduwa white shirt', categoryId: 'shirts', price: 6900, colours: ['White'], sizes: MEN, images: ['white-shirt'], tags: [], addedDaysAgo: 130,
    description: 'Crisp white linen with a band collar. Weddings, poruwa ceremonies and office Fridays.', ...LINEN },
  { id: 'floral-camp-shirt', name: 'Floral camp shirt', categoryId: 'shirts', price: 5500, sale: 3900, colours: ['Mustard'], sizes: MEN, images: ['floral-camp'], tags: [], addedDaysAgo: 100,
    description: 'An open camp collar and a big navy flower print on mustard.', fabric: 'Cotton-viscose', care: 'Machine wash 30°C inside out' },
  { id: 'linen-shirt-jacket', name: 'Linen shirt jacket', categoryId: 'shirts', price: 7900, colours: ['Natural', 'Stone'], sizes: MEN, images: ['shirt-jacket'], tags: ['new'], addedDaysAgo: 4,
    description: 'Heavier linen cut as a light jacket, with two patch pockets. For hill-country evenings.', ...LINEN },
  { id: 'washed-overshirt', name: 'Washed linen overshirt', categoryId: 'shirts', price: 7500, colours: ['Rust', 'Blush', 'Navy'], sizes: MEN, images: ['overshirt'], tags: [], addedDaysAgo: 75,
    description: 'Garment-washed for a soft, lived-in feel. Wear it open over a tee.', ...LINEN },
  { id: 'heavy-cotton-tee', name: 'Heavy cotton tee', categoryId: 'tees', price: 2900, colours: ['Cream', 'White'], sizes: MEN, images: ['mens-tee'], tags: ['bestseller'], addedDaysAgo: 160,
    description: 'A thick, straight-cut tee that doesn\'t go see-through.', ...COTTON },
  { id: 'cotton-lounge-shorts', name: 'Cotton lounge shorts', categoryId: 'tees', price: 3900, colours: ['Wine', 'Clay', 'Sand'], sizes: MEN, images: ['shorts'], tags: [], addedDaysAgo: 55,
    description: 'Elastic waist, side pockets and a 7-inch leg.', ...COTTON },
  { id: 'batik-wrap-skirt', name: 'Batik wrap skirt', categoryId: 'batik', price: 5900, colours: ['Indigo'], sizes: FREE, images: ['batik-skirt'], tags: [], addedDaysAgo: 85,
    description: 'A paisley batik in deep indigo and teal that wraps and ties at the waist. One size.', ...BATIK },
  { id: 'batik-sarong', name: 'Hand-dyed batik sarong', categoryId: 'batik', price: 4500, colours: ['Blue floral'], sizes: FREE, images: ['batik-sarong'], tags: ['new'], addedDaysAgo: 15,
    description: 'A full-length sarong with red and blue flowers. Each piece is a little different.', ...BATIK },
  { id: 'batik-scarf', name: 'Batik scarf', categoryId: 'batik', price: 3500, sale: 2800, colours: ['Jade'], sizes: FREE, images: ['batik-scarf'], tags: [], addedDaysAgo: 90,
    description: 'A light, wide scarf in a bright jade batik. Doubles as a beach wrap.', ...BATIK },
];
