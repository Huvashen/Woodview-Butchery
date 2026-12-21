import { Product } from '../../catalogue/domain/catalogue.models';
import { StoreSettings } from '../../settings/domain/store-settings.model';
import { BasketLine } from './basket.models';
import { quoteBasket, validQuantity } from './basket-pricing';

const settings: StoreSettings = {
  id: 1, name: 'Woodview Butchery', address: '', phone: '', whatsapp: '', ordering_enabled: true,
  auto_accept: false, cooking_enabled: true, cooking_method: 'order', cooking_fee_cents: 3000,
  minimum_lead_minutes: 30, maximum_advance_days: 7, collection_interval_minutes: 30,
  trading_hours: [], unavailable_dates: [], customer_notifications: { new: true, confirmed: true, ready: true, cancelled: true, declined: true, edited: true },
  audible_alerts: true, staff_whatsapp_alerts: false,
};
const lamb: Product = {
  id: 'lamb', slug: 'lamb', name: 'Lamb chops', description: '', image_url: null,
  category: 'fresh-meat', unit: 'kg', price_cents: 15000, quantity_presets: [250, 500, 1000, 2000],
  min_quantity: 250, max_quantity: 5000, quantity_increment: 250, custom_quantity: true, active: true,
  available: true, track_stock: false, stock_quantity: null, cooking_allowed: true, cooking_fee_cents: 2000, cooking_minutes: 25, options: [],
};
const wors: Product = { ...lamb, id: 'wors', slug: 'wors', name: 'Wors', price_cents: 10000 };
const burger: Product = { ...lamb, id: 'burger', slug: 'burger', name: 'Burger', category: 'cooked-meals', unit: 'item', price_cents: 6000, quantity_presets: [1, 2, 3], min_quantity: 1, max_quantity: 20, quantity_increment: 1, cooking_allowed: false };

function line(id: string, product: Product, quantity: number, preparation: BasketLine['preparation']): BasketLine {
  return { id, product_id: product.id, quantity, preparation, options: [], instructions: '' };
}

describe('mixed basket pricing', () => {
  it('prices raw meat, braaied meat and meals with one fixed cooking charge', () => {
    const quote = quoteBasket([line('1', lamb, 1000, 'braaied'), line('2', wors, 500, 'raw'), line('3', burger, 2, 'meal')], [lamb, wors, burger], [], settings);
    expect(quote.errors).toEqual([]);
    expect(quote.totalCents).toBe(35000);
    expect(quoteBasket([line('1', lamb, 500, 'braaied'), line('2', wors, 500, 'braaied')], [lamb, wors], [], settings).cookingCents).toBe(3000);
  });

  it('validates quantity presets, custom increments and aggregate tracked stock', () => {
    expect(validQuantity(lamb, 750)).toBe(true);
    expect(validQuantity(lamb, 400)).toBe(false);
    expect(validQuantity({ ...lamb, custom_quantity: false }, 750)).toBe(false);
    const quote = quoteBasket([line('1', lamb, 500, 'raw'), line('2', lamb, 500, 'braaied')], [{ ...lamb, track_stock: true, stock_quantity: 750 }], [], settings);
    expect(quote.errors).toContain('Insufficient stock for Lamb chops.');
  });

  it('charges cooking per kilogram and rejects unavailable cooking', () => {
    const result = quoteBasket([line('1', lamb, 500, 'braaied')], [lamb], [], { ...settings, cooking_method: 'kg', cooking_fee_cents: 2000 });
    expect(result.totalCents).toBe(8500);
    expect(quoteBasket([line('1', lamb, 500, 'braaied')], [lamb], [], { ...settings, cooking_enabled: false }).errors).toHaveLength(1);
  });
});
