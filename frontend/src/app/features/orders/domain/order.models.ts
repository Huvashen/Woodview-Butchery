import { Preparation, ProductCategory, SaleUnit } from '../../catalogue/domain/catalogue.models';

export type OrderStatus = 'new' | 'confirmed' | 'preparing' | 'ready' | 'completed' | 'cancelled' | 'declined';
export type OrderSource = 'website' | 'manual' | 'whatsapp';

export interface SelectedOption {
  option_id: string;
  choice_id: string;
}

export interface OrderLineRequest {
  product_id: string;
  quantity: number;
  preparation: Preparation;
  options: SelectedOption[];
  instructions: string;
}

export interface OrderRequest {
  submission_id: string;
  customer_name: string;
  cellphone: string;
  collection_at: string | null;
  collection_asap: boolean;
  instructions: string;
  items: OrderLineRequest[];
  expected_total_cents: number;
  whatsapp_opt_in?: boolean;
}

export interface OrderOptionSnapshot extends SelectedOption {
  option_label: string;
  choice_label: string;
  price_cents: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  category: ProductCategory;
  unit: SaleUnit;
  quantity: number;
  preparation: Preparation;
  options: OrderOptionSnapshot[];
  instructions: string;
  price_cents: number;
  options_cents: number;
  cooking_cents: number;
  subtotal_cents: number;
  stock_quantity?: number;
}

export interface Order {
  id: string;
  reference: string;
  tracking_token: string;
  source: OrderSource;
  status: OrderStatus;
  customer_name: string;
  cellphone: string;
  collection_at: string;
  collection_asap: boolean;
  instructions: string;
  estimated_total_cents: number;
  cooking_fee_cents: number;
  discount_cents: number;
  actual_paid_cents: number | null;
  paid_at: string | null;
  collected_at: string | null;
  created_at: string;
  updated_at: string;
  order_items: OrderItem[];
}

export interface OrderEvent {
  id: string;
  order_id: string;
  event_type: string;
  status: OrderStatus;
  details: Record<string, unknown>;
  created_at: string;
}

export type OrderReceipt = Pick<Order, 'reference' | 'tracking_token' | 'status' | 'collection_at' | 'collection_asap' | 'estimated_total_cents' | 'cooking_fee_cents' | 'discount_cents' | 'created_at' | 'updated_at' | 'order_items'>;
