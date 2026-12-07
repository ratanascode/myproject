// ─── Your products: edit, add or remove ─────────────────────────────────────
// image: put a photo in shop/public/products/ and write e.g. '/products/rice.jpg'.
// Without an image the emoji is shown on a coloured tile.
import type { Text } from '@/lib/i18n';

export type Category = { id: string; name: Text };
export type Product = {
  id: string;
  category: string;
  name: Text;
  unit: Text;
  price: number; // USD
  description?: Text;
  image?: string;
  emoji?: string;
  color?: string;
  inStock?: boolean; // default true
};

export const categories: Category[] = [
  { id: 'drinks', name: { en: 'Drinks', km: 'ភេសជ្ជៈ' } },
  { id: 'rice', name: { en: 'Rice & dry food', km: 'អង្ករ និងម្ហូបស្ងួត' } },
  { id: 'snacks', name: { en: 'Snacks', km: 'នំចំណី' } },
  { id: 'home', name: { en: 'Household', km: 'គ្រឿងប្រើប្រាស់' } },
];

export const products: Product[] = [
  { id: 'water-24', category: 'drinks', emoji: '💧', color: '#dbeafe', price: 3.5,
    name: { en: 'Drinking water 500ml', km: 'ទឹកបរិសុទ្ធ 500ml' }, unit: { en: 'case of 24', km: 'មួយកេស 24ដប' },
    description: { en: 'Purified bottled water.', km: 'ទឹកបរិសុទ្ធដាក់ដប។' } },
  { id: 'coffee-iced', category: 'drinks', emoji: '☕', color: '#f5e6d3', price: 9,
    name: { en: 'Iced coffee cans', km: 'កាហ្វេទឹកកកកំប៉ុង' }, unit: { en: 'pack of 24', km: 'មួយកញ្ចប់ 24កំប៉ុង' } },
  { id: 'juice-mango', category: 'drinks', emoji: '🥭', color: '#fef3c7', price: 7.5,
    name: { en: 'Mango juice 250ml', km: 'ទឹកស្វាយ 250ml' }, unit: { en: 'case of 24', km: 'មួយកេស 24' } },
  { id: 'tea-green', category: 'drinks', emoji: '🍵', color: '#dcfce7', price: 8,
    name: { en: 'Green tea 330ml', km: 'តែបៃតង 330ml' }, unit: { en: 'case of 24', km: 'មួយកេស 24' } },
  { id: 'rice-jasmine', category: 'rice', emoji: '🌾', color: '#fefce8', price: 26,
    name: { en: 'Jasmine rice', km: 'អង្ករម្លិះ' }, unit: { en: '25 kg bag', km: 'មួយបាវ 25គ.ក' },
    description: { en: 'Soft, fragrant Cambodian jasmine rice. New crop.', km: 'អង្ករម្លិះខ្មែរ ទន់ ក្រអូប។ ស្រូវថ្មី។' } },
  { id: 'rice-white', category: 'rice', emoji: '🍚', color: '#f8fafc', price: 19,
    name: { en: 'White rice', km: 'អង្ករស' }, unit: { en: '25 kg bag', km: 'មួយបាវ 25គ.ក' } },
  { id: 'noodles', category: 'rice', emoji: '🍜', color: '#ffedd5', price: 6.5,
    name: { en: 'Instant noodles', km: 'មីកញ្ចប់' }, unit: { en: 'box of 30', km: 'មួយកេស 30' } },
  { id: 'fish-sauce', category: 'rice', emoji: '🐟', color: '#e0f2fe', price: 5,
    name: { en: 'Fish sauce 700ml', km: 'ទឹកត្រី 700ml' }, unit: { en: 'pack of 6', km: 'មួយកញ្ចប់ 6ដប' } },
  { id: 'chips', category: 'snacks', emoji: '🥔', color: '#fef9c3', price: 4,
    name: { en: 'Potato chips', km: 'ដំឡូងបារាំងចៀន' }, unit: { en: 'pack of 12', km: 'មួយកញ្ចប់ 12' } },
  { id: 'cookies', category: 'snacks', emoji: '🍪', color: '#fde68a', price: 5.5,
    name: { en: 'Butter cookies', km: 'នំប៊ឺ' }, unit: { en: 'tin of 400g', km: 'មួយកំប៉ុង 400ក្រាម' } },
  { id: 'peanuts', category: 'snacks', emoji: '🥜', color: '#fed7aa', price: 3, inStock: false,
    name: { en: 'Roasted peanuts', km: 'សណ្តែកដីលីង' }, unit: { en: 'pack of 10', km: 'មួយកញ្ចប់ 10' } },
  { id: 'soap', category: 'home', emoji: '🧼', color: '#fce7f3', price: 4.5,
    name: { en: 'Bar soap', km: 'សាប៊ូដុំ' }, unit: { en: 'pack of 6', km: 'មួយកញ្ចប់ 6ដុំ' } },
  { id: 'detergent', category: 'home', emoji: '🧺', color: '#ede9fe', price: 7,
    name: { en: 'Laundry powder 3kg', km: 'ម្សៅសាប៊ូ 3គ.ក' }, unit: { en: 'bag', km: 'មួយថង់' } },
  { id: 'tissue', category: 'home', emoji: '🧻', color: '#f1f5f9', price: 3.8,
    name: { en: 'Tissue rolls', km: 'ក្រដាសអនាម័យ' }, unit: { en: 'pack of 10', km: 'មួយកញ្ចប់ 10ដុំ' } },
];

export const productById = (id: string) => products.find((p) => p.id === id);
