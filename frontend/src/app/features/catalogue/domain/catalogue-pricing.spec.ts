import { Product, Promotion } from './catalogue.models';
import { getPromotionalPrice, isProductOrderable } from './catalogue-pricing';

const product: Product = {
  id: 'product-1', slug: 'lamb', name: 'Lamb', description: '', image_url: null,
  category: 'fresh-meat', unit: 'kg', price_cents: 15000,
  quantity_presets: [250, 500, 1000], min_quantity: 250, max_quantity: 5000,
  quantity_increment: 250, custom_quantity: true, active: true, available: true,
  track_stock: false, stock_quantity: null, cooking_allowed: true,
  cooking_fee_cents: 2000, cooking_minutes: 20, options: [],
};

const promotion: Promotion = {
  id: 'special-1', name: 'Special', kind: 'percentage', value: 10, enabled: true,
  starts_at: '2000-01-01T00:00:00Z', ends_at: '2100-01-01T00:00:00Z',
  promotion_products: [{ product_id: product.id, quantity: 1 }],
};

describe('catalogue pricing', () => {
  it('applies the best active eligible unit price', () => {
    expect(getPromotionalPrice(product, [promotion, { ...promotion, kind: 'fixed', value: 12000 }])).toBe(12000);
  });

  it('ignores expired specials, unrelated products and combo prices', () => {
    expect(getPromotionalPrice(product, [
      { ...promotion, ends_at: '2001-01-01T00:00:00Z' },
      { ...promotion, promotion_products: [{ product_id: 'another-product', quantity: 1 }] },
      { ...promotion, kind: 'combo' },
    ])).toBe(15000);
  });

  it('respects manual availability and optional tracked stock', () => {
    expect(isProductOrderable(product)).toBe(true);
    expect(isProductOrderable({ ...product, available: false })).toBe(false);
    expect(isProductOrderable({ ...product, track_stock: true, stock_quantity: 249 })).toBe(false);
  });
});
