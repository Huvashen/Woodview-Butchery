import { CookingMethod } from '../../catalogue/domain/catalogue.models';

export interface TradingHours {
  day: number;
  opens: string;
  closes: string;
  enabled: boolean;
}

export interface StoreSettings {
  id: 1;
  version?: number;
  logo_url?: string | null;
  collection_hours?: TradingHours[] | null;
  name: string;
  address: string;
  phone: string;
  whatsapp: string;
  ordering_enabled: boolean;
  auto_accept: boolean;
  cooking_enabled: boolean;
  cooking_method: CookingMethod;
  cooking_fee_cents: number;
  minimum_lead_minutes: number;
  maximum_advance_days: number;
  collection_interval_minutes: number;
  trading_hours: TradingHours[];
  unavailable_dates: string[];
  customer_notifications: Record<'new' | 'confirmed' | 'ready' | 'cancelled' | 'declined' | 'edited', boolean>;
  audible_alerts: boolean;
  staff_whatsapp_alerts: boolean;
}
