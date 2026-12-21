export type ProductCategory = 'fresh-meat' | 'cooked-meals' | 'braai-packs';
export type SaleUnit = 'kg' | 'item' | 'pack';
export type Preparation = 'raw' | 'braaied' | 'meal';
export type CookingMethod = 'free' | 'order' | 'kg' | 'item' | 'product';

export interface ProductChoice {
  id: string;
  label: string;
  price_cents: number;
}

export interface ProductOption {
  id: string;
  label: string;
  preparations: Preparation[];
  choices: ProductChoice[];
}

export interface Product {
  id: string;
  version?: number;
  slug: string;
  name: string;
  description: string;
  image_url: string | null;
  category: ProductCategory;
  unit: SaleUnit;
  price_cents: number;
  quantity_presets: number[];
  min_quantity: number;
  max_quantity: number;
  quantity_increment: number;
  custom_quantity: boolean;
  active: boolean;
  available: boolean;
  track_stock: boolean;
  stock_quantity: number | null;
  cooking_allowed: boolean;
  cooking_fee_cents: number;
  cooking_minutes: number;
  options: ProductOption[];
}

export type PromotionKind = 'fixed' | 'percentage' | 'combo';

export interface PromotionProduct {
  product_id: string;
  quantity: number;
}

export interface Promotion {
  id: string;
  version?: number;
  name: string;
  kind: PromotionKind;
  value: number;
  starts_at: string;
  ends_at: string;
  enabled: boolean;
  promotion_products: PromotionProduct[];
}

export interface Catalogue {
  products: Product[];
  promotions: Promotion[];
}

export const PRODUCT_CATEGORIES: ReadonlyArray<{ id: ProductCategory; label: string }> = [
  { id: 'fresh-meat', label: 'Fresh meat' },
  { id: 'cooked-meals', label: 'Cooked meals' },
  { id: 'braai-packs', label: 'Braai packs' },
];
