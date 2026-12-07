export type Kind = 'categories' | 'items' | 'tables' | 'ingredients' | 'staff' | 'attendance' | 'expenses' | 'orders' | 'closings';
export const KINDS: Kind[] = ['categories', 'items', 'tables', 'ingredients', 'staff', 'attendance', 'expenses', 'orders', 'closings'];

export interface Category { id: string; name: string; name_km?: string; emoji?: string; color?: string; sort?: number }
export interface RecipeLine { ingredient_id: string; qty: number }
export interface Item {
  id: string; name: string; name_km?: string; category_id: string; price: number; cost?: number;
  photo?: string; available?: boolean; recipe?: RecipeLine[];
}
export interface Table { id: string; name: string; seats?: number; zone?: string }
export interface Ingredient { id: string; name: string; unit: string; qty: number; min: number; cost?: number }
export interface Staff {
  id: string; name: string; role?: string; phone?: string; pin?: string;
  shift_start?: string; shift_end?: string; wage_hour?: number; active?: boolean;
}
export interface Attendance { id: string; staff_id: string; staff_name?: string; date: string; in: string; out?: string | null }
export interface Expense { id: string; date: string; category: string; note?: string; amount: number; method?: PayMethod }

export type PayMethod = 'cash' | 'khqr' | 'aba' | 'card';
export interface OrderLine { item_id: string; name: string; name_km?: string; price: number; qty: number; note?: string }
export interface Payment { method: PayMethod; paid_usd: number; paid_khr: number; change_usd: number; change_khr: number; rate: number }
export interface Order {
  id: string; no: string; created_at: string;
  status: 'new' | 'open' | 'paid' | 'void';
  source?: 'pos' | 'mini'; type?: 'dine' | 'take';
  table_id?: string | null; customer_name?: string; customer_note?: string;
  lines: OrderLine[]; subtotal: number;
  discount?: { type: '%' | '$'; value: number } | null; discount_amt: number; total: number;
  payment?: Payment; paid_at?: string; staff_name?: string; void_reason?: string;
}
export interface Closing {
  id: string; date: string; created_at: string; staff_name?: string;
  opening_float: number; counted_usd: number; counted_khr: number; rate: number;
  expected_cash: number; counted_total: number; diff: number; note?: string;
  z: { orders: number; gross: number; discounts: number; net: number; voids: number; by_method: Record<string, number>; cash_expenses: number };
}

export interface ShopSettings {
  name_km?: string; address?: string; phone?: string; logo?: string;
  rate?: number; receipt_footer?: string; currency_round?: number;
  khqr?: { bakong_id?: string; merchant_name?: string; city?: string; image?: string };
  telegram?: { token?: string; chat_id?: string; enabled?: boolean };
  late_grace_min?: number; mini_open?: boolean;
  /** shown to customers in the Mini App, e.g. an invitation to the fabric library */
  welcome?: string;
}
export interface Shop { id: string; name: string; join_code?: string; settings: ShopSettings }
export interface Member { user_id: string; name: string; role: 'owner' | 'manager' | 'cashier' }
