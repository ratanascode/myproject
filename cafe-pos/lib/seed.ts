import { DEMO_SHOP, demoWrite } from './db';
import { addDays, dayOf, pad, r2, today } from './utils';
import type { Category, Expense, Ingredient, Item, Order, Staff, Table, Attendance, PayMethod } from './types';

/** Fills this browser with a sample café so every screen has something to show. */
export function seedDemo() {
  const cats: Category[] = [
    { id: 'c-coffee', name: 'Coffee', name_km: 'កាហ្វេ', emoji: '☕', color: '#9a3412', sort: 1 },
    { id: 'c-tea', name: 'Tea', name_km: 'តែ', emoji: '🍵', color: '#15803d', sort: 2 },
    { id: 'c-frappe', name: 'Frappé & Smoothie', name_km: 'ក្រឡុក', emoji: '🥤', color: '#be185d', sort: 3 },
    { id: 'c-bakery', name: 'Bakery', name_km: 'នំ', emoji: '🥐', color: '#b45309', sort: 4 },
  ];
  const ing: Ingredient[] = [
    { id: 'i-bean', name: 'Coffee beans', unit: 'g', qty: 2400, min: 1000, cost: 0.02 },
    { id: 'i-milk', name: 'Fresh milk', unit: 'ml', qty: 3500, min: 4000, cost: 0.002 },
    { id: 'i-cmilk', name: 'Condensed milk', unit: 'ml', qty: 1800, min: 800, cost: 0.004 },
    { id: 'i-tea', name: 'Tea leaves', unit: 'g', qty: 600, min: 300, cost: 0.03 },
    { id: 'i-cup', name: 'Takeaway cups', unit: 'pcs', qty: 85, min: 100, cost: 0.08 },
    { id: 'i-croissant', name: 'Croissant (frozen)', unit: 'pcs', qty: 24, min: 10, cost: 0.6 },
  ];
  const it = (id: string, name: string, name_km: string, category_id: string, price: number, cost: number, recipe: Item['recipe'] = []): Item =>
    ({ id, name, name_km, category_id, price, cost, available: true, recipe });
  const items: Item[] = [
    it('m-ice-latte', 'Iced latte', 'ឡាតេទឹកកក', 'c-coffee', 2.5, 0.7, [{ ingredient_id: 'i-bean', qty: 18 }, { ingredient_id: 'i-milk', qty: 150 }, { ingredient_id: 'i-cup', qty: 1 }]),
    it('m-hot-latte', 'Hot latte', 'ឡាតេក្តៅ', 'c-coffee', 2.25, 0.6, [{ ingredient_id: 'i-bean', qty: 18 }, { ingredient_id: 'i-milk', qty: 180 }]),
    it('m-americano', 'Americano', 'អាមេរិកាណូ', 'c-coffee', 1.75, 0.4, [{ ingredient_id: 'i-bean', qty: 18 }, { ingredient_id: 'i-cup', qty: 1 }]),
    it('m-khmer', 'Khmer iced coffee', 'កាហ្វេទឹកដោះគោទឹកកក', 'c-coffee', 1.5, 0.45, [{ ingredient_id: 'i-bean', qty: 15 }, { ingredient_id: 'i-cmilk', qty: 40 }, { ingredient_id: 'i-cup', qty: 1 }]),
    it('m-cappuccino', 'Cappuccino', 'កាពូឈីណូ', 'c-coffee', 2.25, 0.6, [{ ingredient_id: 'i-bean', qty: 18 }, { ingredient_id: 'i-milk', qty: 120 }]),
    it('m-mocha', 'Iced mocha', 'ម៉ូកាទឹកកក', 'c-coffee', 2.75, 0.85, [{ ingredient_id: 'i-bean', qty: 18 }, { ingredient_id: 'i-milk', qty: 150 }, { ingredient_id: 'i-cup', qty: 1 }]),
    it('m-greentea', 'Iced green tea latte', 'តែបៃតងទឹកដោះគោ', 'c-tea', 2.25, 0.6, [{ ingredient_id: 'i-tea', qty: 8 }, { ingredient_id: 'i-milk', qty: 150 }, { ingredient_id: 'i-cup', qty: 1 }]),
    it('m-lemontea', 'Lemon tea', 'តែក្រូចឆ្មា', 'c-tea', 1.5, 0.3, [{ ingredient_id: 'i-tea', qty: 6 }, { ingredient_id: 'i-cup', qty: 1 }]),
    it('m-thaitea', 'Thai milk tea', 'តែថៃ', 'c-tea', 1.75, 0.45, [{ ingredient_id: 'i-tea', qty: 8 }, { ingredient_id: 'i-cmilk', qty: 40 }, { ingredient_id: 'i-cup', qty: 1 }]),
    it('m-passion', 'Passion fruit soda', 'សូដាផាសិន', 'c-tea', 1.75, 0.4, [{ ingredient_id: 'i-cup', qty: 1 }]),
    it('m-caramel-frappe', 'Caramel frappé', 'ការ៉ាមែលក្រឡុក', 'c-frappe', 3, 0.9, [{ ingredient_id: 'i-bean', qty: 15 }, { ingredient_id: 'i-milk', qty: 120 }, { ingredient_id: 'i-cup', qty: 1 }]),
    it('m-mango', 'Mango smoothie', 'ស្វាយក្រឡុក', 'c-frappe', 2.75, 0.8, [{ ingredient_id: 'i-cup', qty: 1 }]),
    it('m-oreo', 'Cookies & cream frappé', 'អូរីអូក្រឡុក', 'c-frappe', 3, 0.9, [{ ingredient_id: 'i-milk', qty: 150 }, { ingredient_id: 'i-cup', qty: 1 }]),
    it('m-croissant', 'Butter croissant', 'នំក្រូសង់', 'c-bakery', 1.75, 0.65, [{ ingredient_id: 'i-croissant', qty: 1 }]),
    it('m-muffin', 'Blueberry muffin', 'នំម៉ាហ្វីន', 'c-bakery', 1.5, 0.5),
    it('m-cake', 'Chocolate cake', 'នំសូកូឡា', 'c-bakery', 2.5, 0.9),
  ];
  const tables: Table[] = ['T1', 'T2', 'T3', 'T4', 'T5', 'Bar 1', 'Bar 2'].map((n, i) => ({ id: 't-' + (i + 1), name: n, seats: n.startsWith('Bar') ? 1 : i < 3 ? 2 : 4, zone: n.startsWith('Bar') ? 'Bar' : i < 3 ? 'Inside' : 'Terrace' }));
  const staff: Staff[] = [
    { id: 's-1', name: 'Sokha', role: 'Barista', phone: '012 345 678', pin: '1111', shift_start: '06:30', shift_end: '14:30', wage_hour: 1.5, active: true },
    { id: 's-2', name: 'Dara', role: 'Cashier', phone: '015 222 333', pin: '2222', shift_start: '07:00', shift_end: '15:00', wage_hour: 1.4, active: true },
    { id: 's-3', name: 'Srey Neang', role: 'Barista', phone: '096 777 888', pin: '3333', shift_start: '13:00', shift_end: '21:00', wage_hour: 1.5, active: true },
    { id: 's-4', name: 'Vibol', role: 'Waiter', phone: '088 111 222', pin: '4444', shift_start: '14:00', shift_end: '21:00', wage_hour: 1.25, active: true },
  ];

  // deterministic pseudo-random so the demo looks the same each time
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

  const orders: Order[] = [];
  const attendance: Attendance[] = [];
  const expenses: Expense[] = [];
  const end = today();
  const methods: PayMethod[] = ['cash', 'cash', 'cash', 'khqr', 'khqr', 'aba'];
  let n = 0;
  for (let d = 45; d >= 0; d--) {
    const day = addDays(end, -d);
    const weekend = [0, 6].includes(new Date(day + 'T00:00').getDay());
    const count = d === 0 ? 18 : Math.round((weekend ? 34 : 24) + rnd() * 14);
    for (let k = 0; k < count; k++) {
      const h = 7 + Math.floor(rnd() * 13);
      const at = new Date(`${day}T${pad(h)}:${pad(Math.floor(rnd() * 60))}:00`);
      if (d === 0 && at > new Date()) continue;
      const lines = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => {
        const m = pick(items);
        return { item_id: m.id, name: m.name, name_km: m.name_km, price: m.price, qty: 1 + Math.floor(rnd() * 2) };
      });
      const subtotal = r2(lines.reduce((s, l) => s + l.price * l.qty, 0));
      const disc = rnd() < 0.08 ? r2(subtotal * 0.1) : 0;
      const total = r2(subtotal - disc);
      const method = pick(methods);
      const st = pick(staff.slice(0, 3));
      const isVoid = rnd() < 0.015;
      n++;
      orders.push({
        id: 'o-' + n, no: String(1000 + n), created_at: at.toISOString(), status: isVoid ? 'void' : 'paid', source: 'pos',
        type: rnd() < 0.55 ? 'take' : 'dine', table_id: null, lines, subtotal,
        discount: disc ? { type: '%', value: 10 } : null, discount_amt: disc, total,
        payment: { method, paid_usd: total, paid_khr: 0, change_usd: 0, change_khr: 0, rate: 4100 },
        paid_at: at.toISOString(), staff_name: st.name, void_reason: isVoid ? 'Wrong item' : undefined,
      });
    }
    if (d <= 20) {
      for (const s of staff) {
        if (rnd() < 0.12) continue;
        const late = rnd() < 0.2 ? Math.floor(rnd() * 25) : -Math.floor(rnd() * 10);
        const [sh, sm] = s.shift_start!.split(':').map(Number);
        const [eh, em] = s.shift_end!.split(':').map(Number);
        const inAt = new Date(`${day}T00:00:00`); inAt.setHours(sh, sm + late);
        if (d === 0 && inAt > new Date()) continue;
        const outAt = new Date(`${day}T00:00:00`); outAt.setHours(eh, em + Math.floor(rnd() * 50) - 5);
        attendance.push({ id: `a-${d}-${s.id}`, staff_id: s.id, staff_name: s.name, date: day, in: inAt.toISOString(), out: d === 0 ? null : outAt.toISOString() });
      }
    }
    if (rnd() < 0.3 || d % 7 === 1) expenses.push({ id: 'e-' + d, date: day, category: pick(['Ingredients', 'Ingredients', 'Supplies', 'Ice', 'Utilities']), note: pick(['Market run', 'Milk delivery', 'Ice blocks', 'Cups & straws', 'Electricity']), amount: r2(5 + rnd() * 35), method: 'cash' });
    if (day.endsWith('-01')) expenses.push({ id: 'e-rent-' + d, date: day, category: 'Rent', note: 'Shop rent', amount: 300, method: 'aba' });
  }
  // two open orders so the POS and Orders screens show something live
  orders.push({ id: 'o-open-1', no: 'M' + pad(new Date().getHours()) + '1201', created_at: new Date().toISOString(), status: 'new', source: 'mini', type: 'dine', table_id: 't-4', customer_name: 'Lina', customer_note: 'Less sugar please', lines: [{ item_id: 'm-ice-latte', name: 'Iced latte', name_km: 'ឡាតេទឹកកក', price: 2.5, qty: 2 }, { item_id: 'm-croissant', name: 'Butter croissant', name_km: 'នំក្រូសង់', price: 1.75, qty: 1 }], subtotal: 6.75, discount_amt: 0, total: 6.75 });
  orders.push({ id: 'o-open-2', no: String(1000 + n + 1), created_at: new Date().toISOString(), status: 'open', source: 'pos', type: 'dine', table_id: 't-2', lines: [{ item_id: 'm-khmer', name: 'Khmer iced coffee', name_km: 'កាហ្វេទឹកដោះគោទឹកកក', price: 1.5, qty: 2 }], subtotal: 3, discount_amt: 0, total: 3, staff_name: 'Dara' });

  const byId = (a: any[]) => Object.fromEntries(a.map((x) => [x.id, x]));
  demoWrite({
    shop: {
      id: DEMO_SHOP, name: 'Acacia Cambodia Cafe', join_code: 'DEMO42',
      settings: { name_km: 'អាកាស្យា កម្ពុជា កាហ្វេ', address: 'St. 240, Phnom Penh', phone: '012 000 111', rate: 4100, receipt_footer: 'Thank you! Enjoy our fabric library. Wi-Fi: acaciacafe', welcome: 'Enjoy your coffee and browse our fabric library while you wait. Ask us for samples!', khqr: { bakong_id: 'acaciacafe@aclb', merchant_name: 'Acacia Cambodia Cafe', city: 'Phnom Penh' }, late_grace_min: 5, mini_open: true },
    },
    records: {
      categories: byId(cats), items: byId(items), tables: byId(tables), ingredients: byId(ing), staff: byId(staff),
      attendance: byId(attendance), expenses: byId(expenses), orders: byId(orders), closings: {},
    },
  });
  void dayOf;
}
