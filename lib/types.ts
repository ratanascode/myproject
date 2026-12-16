export type Level = 'view' | 'create' | 'edit' | 'delete' | 'export';
export const LEVELS: Level[] = ['view', 'create', 'edit', 'delete', 'export'];

export type Module =
  | 'dashboard' | 'customers' | 'products' | 'stock' | 'import' | 'quotations'
  | 'orders' | 'postcards' | 'samples' | 'settings' | 'audit';
export const MODULES: Module[] = [
  'dashboard', 'customers', 'products', 'stock', 'import', 'quotations', 'orders', 'postcards', 'samples', 'settings', 'audit',
];
/** How a module is named in the permission table. */
export const MODULE_LABEL: Partial<Record<Module, string>> = { stock: 'Stock & Price' };

export interface Visibility {
  hidden_brands: string[];
  hidden_customers: string[];
  hidden_groups: string[];
  show_cost: boolean;
  show_margin: boolean;
  show_company_totals: boolean;
  only_assigned: boolean;
  /** A branch login: sees only Stock & Price, with its own country's prices (price_list). */
  branch_only?: boolean;
  price_list?: string | null;
}

/** One country's price list for Stock & Price (its own currency). source 'products' = our product list prices. */
export interface PriceList { id: string; name: string; currency: string; symbol?: string | null; source: 'upload' | 'products'; company?: string | null; contact?: string | null; active?: boolean; created_at?: string; updated_at?: string }
export interface PriceListItem { id: string; price_list_id: string; brand?: string | null; collection?: string | null; design?: string | null; code?: string | null; price: number; unit?: string | null; created_at?: string }

export interface Profile {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'staff';
  title?: string;
  avatar?: string | null; // small data URL
  permissions: Partial<Record<Module, Level[]>>;
  visibility: Visibility;
  prefs?: Record<string, any>;
  mfa_secret?: string | null; // demo mode only
  password?: string; // demo mode only
  active?: boolean;
  created_at?: string;
}

export interface Customer {
  id: string;
  name: string;
  company?: string;
  contact_person?: string;
  logo?: string | null; // small data URL
  phone?: string;
  telegram?: string;
  email?: string;
  address?: string;
  lat?: number | null;
  lng?: number | null;
  group_name?: string;
  assigned_to?: string | null;
  payment_terms?: string;
  credit_limit?: number;
  notes?: string;
  tags?: string[];
  created_at?: string;
}

export interface Product {
  created_at?: string;
  id: string;
  brand: string;
  sku: string;
  name: string;
  description?: string;
  unit?: string;
  price: number;
  cost?: number | null;
  active?: boolean;
  updated_at?: string;
  /** fabric catalogue: the collection this design belongs to, its colours, and its use */
  collection_id?: string | null;
  colours?: Colour[];
  use?: string | null;
  /** usable width in cm, and the fibre composition */
  width_cm?: number | null;
  composition?: string | null;
  /** false = the design uses its collection's price (kept in `price` automatically) */
  price_own?: boolean;
}
export interface Colour { name: string; code?: string; image?: string } // image: a picture link (e.g. the supplier's swatch photo)
export type SampleKind = 'book' | 'hanger';
export interface SampleStock { id: string; kind: SampleKind; collection_id: string | null; product_id?: string | null; in_stock: number; low_at: number; discontinued?: boolean | null; notes?: string; created_at?: string }
export interface Sample { id: string; stock_id?: string | null; kind: SampleKind; collection_id: string | null; product_id?: string | null; customer_id: string; qty: number; given_on: string; given_by?: string | null; return_by?: string | null; status: 'out' | 'returned' | 'lost'; returned_on?: string | null; note?: string; created_at?: string }
export interface Collection { id: string; brand: string; name: string; code?: string | null; launched?: string | null; use?: string | null; price?: number | null; unit?: string | null; notes?: string; active?: boolean; created_at?: string; updated_at?: string }

export interface PriceHistory { id: string; product_id: string; sku: string; old_price: number; new_price: number; changed_at: string; }
export interface GroupPrice { id: string; product_id: string; group_name: string; price: number; }

export interface Sale {
  id: string;
  invoice_no: string;
  date: string; // yyyy-mm-dd
  customer_id: string;
  customer_name?: string;
  brand: string;
  product?: string;
  sku?: string;
  qty: number;
  unit_price: number;
  amount: number;
  cost?: number | null;
  sales_person?: string | null;
  rate: number;
  import_id?: string | null;
  order_id?: string | null;
}

export interface ImportRecord {
  id: string;
  filename: string;
  kind: 'sales' | 'customers' | 'products' | 'samples';
  uploaded_by: string;
  uploaded_by_name?: string;
  row_count: number;
  created_ids: string[];
  backup: any[]; // overwritten rows (for undo)
  undone?: boolean;
  created_at: string;
}

export interface ImportTemplate { id: string; name: string; kind: string; mapping: Record<string, string>; created_at?: string; }

export interface ExchangeRate { id: string; effective_date: string; rate: number; note?: string; created_by?: string; created_at?: string; }

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'converted';
export interface Quotation {
  id: string;
  number: string;
  customer_id: string | null;
  date: string;
  valid_until?: string;
  status: QuoteStatus;
  total: number;
  rate: number;
  grid: any;
  created_by?: string;
  sales_person?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface OrderItem { sku: string; name: string; brand: string; unit: string; qty: number; price: number; amount: number; }
export type DeliveryStatus = 'pending' | 'in_transit' | 'delivered' | 'cancelled';
export interface Order {
  id: string;
  number: string;
  quotation_id?: string | null;
  customer_id: string;
  date: string;
  items: OrderItem[];
  total: number;
  rate: number;
  delivery_status: DeliveryStatus;
  delivery_due?: string | null;
  delivered_at?: string | null;
  payment_due?: string | null;
  paid_amount: number;
  sales_person?: string | null;
  notes?: string;
  created_at?: string;
}

export interface Activity { id: string; customer_id: string; type: 'note' | 'call' | 'payment' | 'meeting'; text: string; amount?: number; date: string; by?: string; by_name?: string; }
export interface Task { id: string; customer_id: string; title: string; due: string; done: boolean; assigned_to?: string | null; created_at?: string; }
export interface AuditEntry { id: string; user_id: string; user_name: string; action: string; entity: string; entity_id?: string; details?: string; at: string; }
export interface Target { id: string; user_id: string; year: number; month: number; amount: number; }
export interface ShareLink { id: string; token: string; kind: string; payload: any; expires_at?: string | null; created_at?: string; }

export type DocKind = 'quotation' | 'invoice' | 'receipt' | 'delivery_note';
export interface Doc {
  id: string;
  kind: Exclude<DocKind, 'quotation'>;
  number: string;
  order_id?: string | null;
  customer_id: string | null;
  date: string;
  grid: any;
  rate: number;
  total: number;
  amount?: number | null; // receipts: amount received
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}
export interface Layout { id: string; name: string; kind: DocKind; grid: any; is_default?: boolean; created_by?: string; created_at?: string }
export interface Comment { id: string; entity: 'customer' | 'quotation' | 'order'; entity_id: string; body: string; mentions: string[]; by: string; by_name: string; created_at: string }

