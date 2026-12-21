import { Product } from '../../catalogue/domain/catalogue.models';
import { StoreSettings } from '../../settings/domain/store-settings.model';
import { OrderLineRequest } from './order.models';

const johannesburgFormatter = new Intl.DateTimeFormat('en-ZA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Johannesburg' });

export function formatCollectionTime(date: string): string {
  return johannesburgFormatter.format(new Date(date));
}

export function previewCollectionTimes(settings: StoreSettings, items: OrderLineRequest[], products: readonly Product[], now = new Date()): string[] {
  const preparation = Math.max(0, ...items.map((item) => item.preparation === 'raw' ? 0 : products.find((product) => product.id === item.product_id)?.cooking_minutes ?? 0));
  const earliest = now.getTime() + Math.max(preparation, settings.minimum_lead_minutes) * 60_000;
  const latest = now.getTime() + settings.maximum_advance_days * 86_400_000;
  const start = new Date(now.getTime() + 2 * 3_600_000);
  start.setUTCHours(0, 0, 0, 0);
  const slots: string[] = [];
  for (let offset = 0; offset <= Math.min(settings.maximum_advance_days, 90); offset++) {
    const localDate = new Date(start.getTime() + offset * 86_400_000);
    const date = localDate.toISOString().slice(0, 10);
    if (settings.unavailable_dates.includes(date)) continue;
    const hours = (settings.collection_hours ?? settings.trading_hours).find((day) => day.day === localDate.getUTCDay() && day.enabled);
    if (!hours) continue;
    const opens = Date.parse(`${date}T${hours.opens.slice(0, 5)}:00+02:00`);
    const closes = Date.parse(`${date}T${hours.closes.slice(0, 5)}:00+02:00`);
    for (let slot = opens; slot < closes; slot += settings.collection_interval_minutes * 60_000) {
      if (slot >= earliest && slot <= latest) slots.push(new Date(slot).toISOString());
    }
  }
  return slots;
}
