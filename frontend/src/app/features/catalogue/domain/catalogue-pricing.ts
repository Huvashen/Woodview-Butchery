import { Product, Promotion } from './catalogue.models';

export function activePromotions(promotions: readonly Promotion[], now = new Date()): Promotion[] {
  return promotions.filter((promotion) => promotion.enabled && new Date(promotion.starts_at) <= now && now <= new Date(promotion.ends_at));
}

export function getPromotionalPrice(product: Product, promotions: readonly Promotion[]): number {
  const prices = activePromotions(promotions)
    .filter((promotion) => promotion.kind !== 'combo' && promotion.promotion_products.some((line) => line.product_id === product.id))
    .map((promotion) => promotion.kind === 'fixed' ? promotion.value : Math.round(product.price_cents * (100 - promotion.value) / 100));
  return Math.min(product.price_cents, ...prices);
}

export function isProductOrderable(product: Product): boolean {
  return product.active && product.available && (!product.track_stock || (product.stock_quantity ?? 0) >= product.min_quantity);
}
