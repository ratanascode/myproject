// Shared by the browser and the server: the server recomputes everything from here,
// so prices in the order always come from data/products.ts, never from the browser.
import { productById } from '@/data/products';
import { shop } from '@/shop.config';

export type CartLine = { id: string; qty: number };
export type OrderInput = {
  name: string;
  phone: string;
  telegram?: string;
  method: 'pickup' | 'delivery';
  area?: string;
  address?: string;
  location?: { lat: number; lng: number };
  payment: 'cod' | 'transfer';
  note?: string;
  lang: 'en' | 'km';
  items: CartLine[];
};

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function totals(items: CartLine[], method: 'pickup' | 'delivery', areaId?: string) {
  const lines = items
    .map((l) => ({ ...l, product: productById(l.id) }))
    .filter((l): l is CartLine & { product: NonNullable<ReturnType<typeof productById>> } => !!l.product && l.qty > 0);
  const subtotal = round2(lines.reduce((s, l) => s + l.product.price * l.qty, 0));
  const area = shop.deliveryAreas.find((a) => a.id === areaId);
  let delivery = 0;
  if (method === 'delivery' && area) delivery = shop.freeDeliveryFrom > 0 && subtotal >= shop.freeDeliveryFrom ? 0 : area.fee;
  return { lines, subtotal, delivery, total: round2(subtotal + delivery), area };
}

export const PHONE_RE = /^\+?[0-9][0-9 \-]{5,18}$/;

/** Returns an error message, or null when the order is fine. */
export function validateOrder(o: any): string | null {
  if (!o || typeof o !== 'object') return 'Invalid order';
  const str = (v: any, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
  if (!str(o.name, 80)) return 'Name is required';
  if (typeof o.phone !== 'string' || !PHONE_RE.test(o.phone.trim())) return 'Phone is invalid';
  if (o.telegram != null && (typeof o.telegram !== 'string' || o.telegram.length > 40)) return 'Telegram is invalid';
  if (o.method !== 'pickup' && o.method !== 'delivery') return 'Choose pickup or delivery';
  if (o.method === 'delivery') {
    if (!shop.deliveryAreas.some((a) => a.id === o.area)) return 'Choose a delivery area';
    if (!str(o.address, 300)) return 'Address is required';
  }
  if (o.location != null) {
    const { lat, lng } = o.location;
    if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180) return 'Location is invalid';
  }
  if (o.payment !== 'cod' && o.payment !== 'transfer') return 'Choose a payment method';
  if (o.note != null && (typeof o.note !== 'string' || o.note.length > 500)) return 'Note is too long';
  if (!Array.isArray(o.items) || o.items.length === 0 || o.items.length > 100) return 'Cart is empty';
  for (const l of o.items) {
    const p = productById(l?.id);
    if (!p) return 'Unknown product';
    if (p.inStock === false) return `${p.name.en} is out of stock`;
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 999) return 'Invalid quantity';
  }
  return null;
}
