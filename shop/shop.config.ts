// ─── Your shop settings: edit these ─────────────────────────────────────────
import type { Text } from '@/lib/i18n';

export const shop = {
  name: { en: 'My Shop', km: 'ហាងរបស់ខ្ញុំ' } as Text,
  tagline: { en: 'Order online. We confirm on Telegram.', km: 'កុម្មង់តាមអនឡាញ។ យើងបញ្ជាក់តាម Telegram។' } as Text,
  // Your public Telegram username, without @. Customers tap "Chat with us" to reach it.
  telegramUsername: 'myshop',
  phone: '012 345 678',
  // 1 USD in riel, for showing prices in KHR
  khrRate: 4100,
  // Delivery areas and their fee in USD. Pickup is always free.
  deliveryAreas: [
    { id: 'pp-center', name: { en: 'Phnom Penh – city centre', km: 'ភ្នំពេញ – កណ្តាលក្រុង' } as Text, fee: 1 },
    { id: 'pp-outer', name: { en: 'Phnom Penh – outer khans', km: 'ភ្នំពេញ – ខណ្ឌជាយក្រុង' } as Text, fee: 2 },
    { id: 'province', name: { en: 'Province (by bus/courier)', km: 'ខេត្ត (តាមឡាន/ក្រុមហ៊ុនដឹក)' } as Text, fee: 3 },
  ],
  // Orders of this amount (USD) or more get free delivery. Use 0 to turn off.
  freeDeliveryFrom: 30,
  // Text under "Pay by bank transfer"
  bankInfo: { en: 'ABA / KHQR: we send the QR on Telegram', km: 'ABA / KHQR៖ យើងផ្ញើ QR តាម Telegram' } as Text,
};
