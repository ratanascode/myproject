'use client';
import { db } from './db';
import { buildTemplate, fillItems, readItems } from './grid';
import { DEFAULT_VIS, addDays, today } from './utils';
import { MODULES } from './types';

// deterministic PRNG so the demo looks the same everywhere
let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

export const DEFAULT_SETTINGS = {
  company: {
    name: 'Mekong Trading Co., Ltd.',
    tagline: 'Distributor of quality consumer brands',
    address: '#25, St. 271, Sangkat Tuol Tumpung, Phnom Penh, Cambodia',
    phone: '+855 12 345 678',
    email: 'sales@mekongtrading.example',
    legal_name: '',
  },
  quote: {
    prefix: 'Q-', order_prefix: 'SO-', invoice_prefix: 'IV-', receipt_prefix: 'RC-', delivery_note_prefix: 'DN-', validity_days: 15, vat_pct: 10, item_rows: 12,
    terms: [
      '1. Prices are in USD and exclude delivery outside Phnom Penh unless stated.',
      '2. Payment: as per agreed payment terms. Bank: ABA / ACLEDA.',
      '3. Delivery within 3–5 working days after order confirmation.',
    ],
    footer: 'Thank you for your business! / សូមអរគុណចំពោះការគាំទ្រ!',
    invoice_terms: [
      '1. Please pay by the due date shown above.',
      '2. Bank transfer: ABA / ACLEDA — please write the invoice number in the transfer note.',
      '3. Goods remain the property of the seller until paid in full.',
    ],
  },
  inactive_days: 60,
  due_soon_days: 3,
  default_delivery_days: 5,
  postcard_message: 'Thank you for growing with us this year. We look forward to serving you in the year ahead!',
  labels: {} as Record<string, { en?: string; km?: string }>,
};

const BRANDS: Record<string, [string, string, number][]> = {
  'Angkor Foods': [['AF-101', 'Fish Sauce 700ml', 1.1], ['AF-102', 'Soy Sauce 500ml', 0.9], ['AF-103', 'Oyster Sauce 300g', 1.4], ['AF-104', 'Chili Paste 200g', 0.8], ['AF-105', 'Prahok Jar 400g', 2.2], ['AF-106', 'Kampot Pepper 100g', 3.5]],
  'Mekong Beverages': [['MB-201', 'Drinking Water 500ml x24', 2.6], ['MB-202', 'Iced Coffee Can 250ml x24', 9.8], ['MB-203', 'Lemon Tea 330ml x24', 8.4], ['MB-204', 'Soda Orange 330ml x24', 7.2], ['MB-205', 'Energy Drink 250ml x24', 10.5]],
  'Lotus Home Care': [['LH-301', 'Dish Soap 800ml', 1.6], ['LH-302', 'Laundry Powder 3kg', 6.9], ['LH-303', 'Floor Cleaner 1L', 2.1], ['LH-304', 'Hand Soap 250ml', 1.3], ['LH-305', 'Bleach 1L', 1.2]],
  'Royal Rice': [['RR-401', 'Jasmine Rice 25kg', 24.0], ['RR-402', 'Fragrant Rice 50kg', 46.0], ['RR-403', 'White Rice 50kg', 38.0], ['RR-404', 'Brown Rice 5kg', 7.5]],
  'Tonle Snacks': [['TS-501', 'Banana Chips 150g x12', 7.8], ['TS-502', 'Cassava Crackers 100g x20', 9.0], ['TS-503', 'Peanut Brittle 200g x12', 10.2], ['TS-504', 'Rice Cracker 120g x12', 6.6]],
  'Sun Paper': [['SP-601', 'Tissue Box 150 sheets x10', 5.4], ['SP-602', 'Toilet Roll 10-pack', 3.9], ['SP-603', 'Kitchen Towel 2-pack', 2.2], ['SP-604', 'Napkins 100pcs x20', 6.0]],
};
const UNITS: Record<string, string> = { 'Angkor Foods': 'Carton', 'Mekong Beverages': 'Case', 'Lotus Home Care': 'Carton', 'Royal Rice': 'Bag', 'Tonle Snacks': 'Box', 'Sun Paper': 'Pack' };

const SHOPS = ['Sokha Mini Mart', 'Dara Wholesale', 'Chantha Grocery', 'Lucky Supermarket', 'Kim Heng Trading', 'Srey Mom Shop', 'Pisey Store', 'Vannak Restaurant', 'Bopha Market Stall', 'Rithy Distribution', 'Sophea Mart', 'Malis Cafe', 'Phnom Penh Fresh', 'Siem Reap Supply', 'Battambang Traders', 'Kampot Corner Shop', 'Sihanoukville Mart', 'Takeo Wholesale', 'Kandal Family Store', 'Prey Veng Grocery', 'Svay Rieng Shop', 'Kep Seaside Market', 'Angkor Star Mart', 'Riverside Restaurant', 'Golden Lotus Hotel', 'Chea Brothers', 'Nary Beauty & Home', 'Visal Express Mart', 'Seng Ly Trading', 'Thida Canteen', 'Sambo Mini Mart', 'Kosal Wholesale', 'Raksmey Supermarket', 'Heng Heng Store', 'Monyroth Shop', 'Champa Guesthouse'];
const GROUPS = ['Wholesaler', 'Retailer', 'Mini Mart', 'Restaurant / Hotel', 'Supermarket'];
const CITIES: [string, number, number][] = [['Phnom Penh', 11.5564, 104.9282], ['Siem Reap', 13.3633, 103.8564], ['Battambang', 13.0957, 103.2022], ['Kampot', 10.6104, 104.181], ['Sihanoukville', 10.6253, 103.5234], ['Takeo', 10.9908, 104.785]];

export async function seedDemo() {
  seed = 42;
  const allPerms = Object.fromEntries(MODULES.map((m) => [m, ['view', 'create', 'edit', 'delete', 'export']]));
  const admin = {
    id: 'u-admin', email: 'admin@demo.com', password: 'demo1234', name: 'Sophal (Owner)', role: 'admin', title: 'Owner',
    permissions: allPerms, visibility: { ...DEFAULT_VIS, show_cost: true, show_margin: true, show_company_totals: true, only_assigned: false }, active: true,
  };
  const dara = {
    id: 'u-dara', email: 'sales@demo.com', password: 'demo1234', name: 'Dara', role: 'staff', title: 'Sales Executive',
    permissions: { dashboard: ['view'], customers: ['view', 'create', 'edit'], products: ['view'], quotations: ['view', 'create', 'edit', 'export'], orders: ['view', 'create'], postcards: ['view', 'export'], samples: ['view', 'create', 'edit', 'export'] },
    visibility: { ...DEFAULT_VIS, hidden_brands: ['Royal Rice'], only_assigned: true }, active: true,
  };
  await db.insert('profiles', [admin, dara]);
  await db.insert('settings', [{ id: 'app', value: DEFAULT_SETTINGS }]);
  await db.insert('exchange_rates', [
    { effective_date: '2025-01-01', rate: 4050, note: 'Opening rate 2025' },
    { effective_date: '2025-09-01', rate: 4080, note: '' },
    { effective_date: '2026-01-01', rate: 4100, note: 'Default rate' },
  ]);

  // products
  const products: any[] = [];
  for (const [brand, list] of Object.entries(BRANDS))
    for (const [sku, name, price] of list)
      products.push({ id: 'p-' + sku, brand, sku, name, description: '', unit: UNITS[brand], price, cost: +(price * (0.72 + rnd() * 0.12)).toFixed(2), active: true });
  await db.insert('products', products);
  await db.insert('price_history', products.slice(0, 6).map((p) => ({ product_id: p.id, sku: p.sku, old_price: +(p.price * 0.95).toFixed(2), new_price: p.price, changed_at: '2026-01-15T00:00:00Z' })));

  // customers
  const customers = SHOPS.map((name, i) => {
    const [city, lat, lng] = pick(CITIES);
    const group = name.includes('Wholesale') || name.includes('Trading') || name.includes('Distribution') ? 'Wholesaler'
      : name.includes('Supermarket') ? 'Supermarket' : name.includes('Restaurant') || name.includes('Hotel') || name.includes('Cafe') || name.includes('Canteen') || name.includes('Guesthouse') ? 'Restaurant / Hotel'
      : name.includes('Mart') ? 'Mini Mart' : pick(GROUPS.slice(1, 3));
    return {
      id: 'c-' + (i + 1), name, company: name + (group === 'Wholesaler' ? ' Co., Ltd.' : ''),
      phone: '0' + (10 + Math.floor(rnd() * 89)) + ' ' + (100 + Math.floor(rnd() * 899)) + ' ' + (100 + Math.floor(rnd() * 899)),
      telegram: '@' + name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 12), email: '',
      address: `${city}, Cambodia`, lat: +(lat + (rnd() - 0.5) * 0.05).toFixed(5), lng: +(lng + (rnd() - 0.5) * 0.05).toFixed(5),
      group_name: group, assigned_to: i % 2 === 0 ? 'u-dara' : 'u-admin',
      payment_terms: pick(['Cash on delivery', 'Net 15', 'Net 30']), credit_limit: pick([500, 1000, 2000, 5000]),
      notes: '', tags: rnd() > 0.7 ? ['VIP'] : [], created_at: i < 30 ? '2025-01-0' + (1 + (i % 9)) + 'T00:00:00Z' : '2026-' + String(6 + (i % 5)).padStart(2, '0') + '-10T00:00:00Z',
    };
  });
  await db.insert('customers', customers);

  // sales: Jan 2025 → today
  const sales: any[] = [];
  let inv = 1000;
  const end = today();
  customers.forEach((c, ci) => {
    const size = c.group_name === 'Wholesaler' ? 4 : c.group_name === 'Supermarket' ? 3 : 1;
    const trend = 0.75 + rnd() * 0.6; // growth factor 2026 vs 2025
    const fav = Object.keys(BRANDS).sort(() => rnd() - 0.5).slice(0, 2 + Math.floor(rnd() * 3));
    const startYear = c.created_at.startsWith('2026') ? 2026 : 2025;
    const quiet = ci % 11 === 5; // some customers go inactive
    for (let y = startYear; y <= 2026; y++) for (let m = 1; m <= 12; m++) {
      if (startYear === 2026 && m < +c.created_at.slice(5, 7)) continue;
      if (quiet && y === 2026 && m > 8) continue;
      if (rnd() > 0.62) continue;
      const date = `${y}-${String(m).padStart(2, '0')}-${String(1 + Math.floor(rnd() * 27)).padStart(2, '0')}`;
      if (date > end) continue;
      inv++;
      const lines = 1 + Math.floor(rnd() * 3);
      for (let l = 0; l < lines; l++) {
        const brand = pick(fav);
        const p = pick(products.filter((x) => x.brand === brand));
        const season = 1 + 0.25 * Math.sin(((m - 1) / 12) * Math.PI * 2 + 1);
        const qty = Math.max(1, Math.round(size * (5 + rnd() * 25) * season * (y === 2026 ? trend : 1)));
        const rate = y === 2025 ? (m >= 9 ? 4080 : 4050) : 4100;
        sales.push({
          invoice_no: 'INV-' + inv, date, customer_id: c.id, customer_name: c.name, brand, product: p.name, sku: p.sku,
          qty, unit_price: p.price, amount: +(qty * p.price).toFixed(2), cost: +(qty * p.cost).toFixed(2),
          sales_person: c.assigned_to, rate, import_id: null,
        });
      }
    }
  });
  await db.insert('sales', sales);

  // targets 2026
  const targets: any[] = [];
  for (let m = 1; m <= 12; m++) {
    targets.push({ user_id: 'u-dara', year: 2026, month: m, amount: 9000 + m * 150 });
    targets.push({ user_id: 'u-admin', year: 2026, month: m, amount: 14000 + m * 200 });
  }
  await db.insert('targets', targets);

  // quotations + orders
  const S = DEFAULT_SETTINGS;
  const quotes: any[] = []; const orders: any[] = [];
  for (let i = 0; i < 10; i++) {
    const c = customers[(i * 3) % customers.length];
    const date = addDays(end, -i * 6 - 2);
    const items = Array.from({ length: 2 + (i % 3) }, () => { const p = pick(products); return { sku: p.sku, name: p.name, unit: p.unit, qty: 5 + Math.floor(rnd() * 30), price: p.price }; });
    const number = S.quote.prefix + '2026-' + String(101 + i).padStart(4, '0');
    let grid = buildTemplate({
      company: S.company, number, date, validUntil: addDays(date, S.quote.validity_days),
      customer: { name: c.name, company: c.company, phone: c.phone, address: c.address },
      salesPerson: c.assigned_to === 'u-dara' ? 'Dara' : 'Sophal', terms: S.quote.terms, footer: S.quote.footer, vatPct: S.quote.vat_pct, itemRows: S.quote.item_rows,
    });
    grid = fillItems(grid, items);
    const { total, items: parsed } = readItems(grid, 4100);
    const status = i < 3 ? 'converted' : i < 5 ? 'sent' : i < 7 ? 'draft' : i === 7 ? 'rejected' : 'accepted';
    const q = { id: 'q-' + i, number, customer_id: c.id, date, valid_until: addDays(date, 15), status, total, rate: 4100, grid, created_by: 'u-admin', sales_person: c.assigned_to };
    quotes.push(q);
    if (status === 'converted') {
      const o = {
        id: 'o-' + i, number: S.quote.order_prefix + '2026-' + String(501 + i).padStart(4, '0'), quotation_id: q.id, customer_id: c.id, date,
        items: parsed.map((it) => ({ ...it, brand: products.find((p) => p.sku === it.sku)?.brand || '' })), total, rate: 4100,
        delivery_status: i === 0 ? 'pending' : i === 1 ? 'in_transit' : 'delivered',
        delivery_due: addDays(date, i === 0 ? -1 + 0 : 5), delivered_at: i === 2 ? addDays(date, 3) : null,
        payment_due: addDays(date, 30 - i * 15), paid_amount: i === 2 ? total : 0, sales_person: c.assigned_to,
      };
      orders.push(o);
    }
  }
  // a few older orders: overdue delivery + unpaid invoice
  orders.push({ id: 'o-x1', number: 'SO-2026-0480', customer_id: 'c-4', date: addDays(end, -20), items: [{ sku: 'MB-202', name: 'Iced Coffee Can 250ml x24', brand: 'Mekong Beverages', unit: 'Case', qty: 40, price: 9.8, amount: 392 }], total: 392, rate: 4100, delivery_status: 'in_transit', delivery_due: addDays(end, -6), delivered_at: null, payment_due: addDays(end, -2), paid_amount: 100, sales_person: 'u-admin' });
  orders.push({ id: 'o-x2', number: 'SO-2026-0481', customer_id: 'c-1', date: addDays(end, -3), items: [{ sku: 'LH-302', name: 'Laundry Powder 3kg', brand: 'Lotus Home Care', unit: 'Carton', qty: 20, price: 6.9, amount: 138 }], total: 138, rate: 4100, delivery_status: 'pending', delivery_due: addDays(end, 2), delivered_at: null, payment_due: addDays(end, 12), paid_amount: 0, sales_person: 'u-dara' });
  await db.insert('quotations', quotes);
  await db.insert('orders', orders);

  await db.insert('activities', [
    { customer_id: 'c-1', type: 'call', text: 'Called about new laundry powder promotion. Interested.', date: addDays(end, -4), by: 'u-dara', by_name: 'Dara' },
    { customer_id: 'c-1', type: 'payment', text: 'Cash payment received', amount: 250, date: addDays(end, -12), by: 'u-admin', by_name: 'Sophal (Owner)' },
    { customer_id: 'c-4', type: 'note', text: 'Prefers delivery before 10am.', date: addDays(end, -30), by: 'u-admin', by_name: 'Sophal (Owner)' },
  ]);
  await db.insert('tasks', [
    { customer_id: 'c-1', title: 'Send updated price list', due: addDays(end, 1), done: false, assigned_to: 'u-dara' },
    { customer_id: 'c-4', title: 'Collect outstanding balance', due: addDays(end, -1), done: false, assigned_to: 'u-admin' },
    { customer_id: 'c-7', title: 'Visit shop for new year order', due: addDays(end, 7), done: false, assigned_to: 'u-dara' },
  ]);
  await db.insert('audit_log', [{ user_id: 'system', user_name: 'System', action: 'seed', entity: 'demo', details: 'Demo data created', at: new Date().toISOString() }]);
  await seedSamplesDemo();
  localStorage.setItem('crm:seeded', '1');
}

/** Demo sample books and four months of deliveries/returns. Also runs once for demos created before Samples existed. */
export async function seedSamplesDemo() {
  if (localStorage.getItem('crm:seeded-samples')) return;
  localStorage.setItem('crm:seeded-samples', '1');
  if ((await db.list('sample_books')).length) return;
  const dara = await db.get('profiles', 'u-dara');
  if (dara && !dara.permissions?.samples) await db.update('profiles', 'u-dara', { permissions: { ...dara.permissions, samples: ['view', 'create', 'edit', 'export'] } });
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const books = [
    ['9786040010012', 'Mathematics Grade 5', 'Math', 'Grade 5', 30],
    ['9786040010029', 'Mathematics Grade 6', 'Math', 'Grade 6', 30],
    ['9786040020011', 'English Reader B1', 'English', 'B1', 20],
    ['9786040020028', 'English Reader B2', 'English', 'B2', 20],
    ['9786040030010', 'Science Lab 3', 'Science', 'Grade 3', 15],
    ['9786040040019', 'Khmer Literature 7', 'Khmer', 'Grade 7', 15],
    ['9786040050018', 'World Atlas for Schools', 'Geography', 'All', 10],
    ['9786040060017', 'Phonics Starter', 'English', 'Kindergarten', 25],
  ].map(([code, title, subject, grade, low], i) => ({ id: 'sb-' + (i + 1), code, title, subject, grade, publisher: 'Mekong Education Press', low_stock: low, photo: null, active: true, notes: '' }));
  await db.insert('sample_books', books);
  const custs = ['Sunrise International School', 'Hope Academy', 'Angkor Primary School', 'Mekong Bilingual School', 'Little Stars Kindergarten', 'Riverside High School',
    'Lotus Learning Centre', 'Phnom Penh English Club', 'Bright Future School', 'Golden Gate Academy', 'Siem Reap Community School', 'Kampot Teachers Network']
    .map((name, i) => ({ id: 'sc-' + (i + 1), name, contact_person: ['Ms. Dany', 'Mr. Vuthy', 'Ms. Sreymom', 'Mr. Rithy'][i % 4], phone: '012 ' + (300 + i * 17) + ' ' + (400 + i * 23), active: true }));
  await db.insert('sample_customers', custs);
  const ymd = (d: Date) => d.toISOString().slice(0, 10);
  const now = new Date(); const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 1));
  const who = [['u-admin', 'Sophal (Owner)'], ['u-dara', 'Dara']];
  const moves: any[] = books.map((b) => ({ date: ymd(start), kind: 'in', book_id: b.id, qty: 120 + Math.round(r() * 30) * 10, note: 'Opening stock', by: 'u-admin', by_name: 'Sophal (Owner)' }));
  const days = Math.floor((+now - +start) / 864e5);
  for (let i = 0; i < 70; i++) {
    const d = new Date(+start + Math.floor(r() * days) * 864e5); const [by, by_name] = who[Math.floor(r() * 2)];
    const b = books[Math.floor(r() * books.length)]; const c = 'sc-' + (1 + Math.floor(r() * 12));
    const k = r();
    if (k < 0.72) moves.push({ date: ymd(d), kind: 'delivered', book_id: b.id, customer_id: c, qty: 2 + Math.floor(r() * 12), by, by_name, received_by: r() > 0.5 ? 'Teacher' : '' });
    else if (k < 0.9) moves.push({ date: ymd(d), kind: 'returned', book_id: b.id, customer_id: c, qty: 1 + Math.floor(r() * 4), by, by_name });
    else moves.push({ date: ymd(d), kind: 'in', book_id: b.id, qty: 20 + Math.floor(r() * 4) * 10, by, by_name, note: 'New samples from publisher' });
  }
  await db.insert('sample_moves', moves);
}

/** Demos made before Samples had its own customer list: copy the customers their records use into it. */
export async function migrateSamplesDemo() {
  if (localStorage.getItem('crm:samples-v2')) return;
  localStorage.setItem('crm:samples-v2', '1');
  const [moves, sc, crm] = await Promise.all([db.list('sample_moves'), db.list('sample_customers'), db.list('customers')]);
  const have = new Set(sc.map((c: any) => c.id));
  const need = new Set(moves.map((m: any) => m.customer_id).filter((id: any) => id && !have.has(id)));
  const copy = crm.filter((c: any) => need.has(c.id)).map((c: any) => ({ id: c.id, name: c.name, company: c.company || '', contact_person: c.contact_person || '', phone: c.phone || '', active: true }));
  if (copy.length) await db.insert('sample_customers', copy);
}
