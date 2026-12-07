import { shop } from '@/shop.config';

export type Currency = 'USD' | 'KHR';

export function money(usd: number, cur: Currency) {
  if (cur === 'KHR') {
    const riel = Math.round((usd * shop.khrRate) / 100) * 100; // riel is rounded to 100
    return `${riel.toLocaleString('en-US')}៛`;
  }
  return `$${usd.toFixed(2)}`;
}
