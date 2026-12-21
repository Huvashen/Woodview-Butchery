import { Product, Promotion, SaleUnit } from '../../catalogue/domain/catalogue.models';
import { activePromotions, getPromotionalPrice, isProductOrderable } from '../../catalogue/domain/catalogue-pricing';
import { StoreSettings } from '../../settings/domain/store-settings.model';
import { BasketLine, BasketLineQuote, BasketQuote } from './basket.models';

export function formatQuantity(quantity: number, unit: SaleUnit): string {
  if (unit === 'kg') return quantity >= 1000 ? `${quantity / 1000} kg` : `${quantity} g`;
  return `${quantity} ${unit}${quantity === 1 ? '' : 's'}`;
}

export function validQuantity(product: Product, quantity: number): boolean {
  return Number.isInteger(quantity) && quantity >= product.min_quantity && quantity <= product.max_quantity &&
    (product.quantity_presets.includes(quantity) || (product.custom_quantity && (quantity - product.min_quantity) % product.quantity_increment === 0));
}

function amountForQuantity(priceCents: number, quantity: number, unit: SaleUnit): number {
  return Math.round(priceCents * quantity / (unit === 'kg' ? 1000 : 1));
}

function cookingCharge(line: BasketLine, product: Product, settings: StoreSettings): number {
  if (line.preparation !== 'braaied') return 0;
  switch (settings.cooking_method) {
    case 'kg': return product.unit === 'kg' ? amountForQuantity(settings.cooking_fee_cents, line.quantity, product.unit) : 0;
    case 'item': return product.unit !== 'kg' ? amountForQuantity(settings.cooking_fee_cents, line.quantity, product.unit) : 0;
    case 'product': return amountForQuantity(product.cooking_fee_cents, line.quantity, product.unit);
    default: return 0;
  }
}

export function quoteLine(line: BasketLine, product: Product | undefined, promotions: readonly Promotion[], settings: StoreSettings): BasketLineQuote {
  const errors: string[] = [];
  const quote: BasketLineQuote = { line, product, options: [], baseCents: 0, optionsCents: 0, cookingCents: 0, subtotalCents: 0, errors };
  if (!product) {
    errors.push('This product is no longer on the menu.');
    return quote;
  }
  if (!isProductOrderable(product)) errors.push(`${product.name} is unavailable.`);
  if (!validQuantity(product, line.quantity)) errors.push(`Choose a valid quantity for ${product.name}.`);
  if (product.category === 'cooked-meals' ? line.preparation !== 'meal' : line.preparation === 'meal') errors.push('Choose a valid preparation.');
  if (line.preparation === 'braaied' && (!product.cooking_allowed || !settings.cooking_enabled)) errors.push('Braai preparation is unavailable for this product.');
  const usedOptions = new Set<string>();
  for (const selected of line.options) {
    const option = product.options.find((group) => group.id === selected.option_id && group.preparations.includes(line.preparation));
    const choice = option?.choices.find((item) => item.id === selected.choice_id);
    if (!option || !choice || usedOptions.has(selected.option_id)) {
      errors.push('An option is no longer available.');
      continue;
    }
    usedOptions.add(selected.option_id);
    quote.options.push({ ...selected, option_label: option.label, choice_label: choice.label, price_cents: choice.price_cents });
  }
  quote.baseCents = amountForQuantity(getPromotionalPrice(product, promotions), line.quantity, product.unit);
  quote.optionsCents = quote.options.reduce((sum, option) => sum + amountForQuantity(option.price_cents, line.quantity, product.unit), 0);
  quote.cookingCents = cookingCharge(line, product, settings);
  quote.subtotalCents = quote.baseCents + quote.optionsCents + quote.cookingCents;
  return quote;
}

function comboDiscount(lines: readonly BasketLineQuote[], promotions: readonly Promotion[]): number {
  const available = new Map<string, number>();
  const products = new Map<string, Product>();
  for (const quote of lines) {
    if (!quote.product || quote.errors.length > 0) continue;
    available.set(quote.product.id, (available.get(quote.product.id) ?? 0) + quote.line.quantity);
    products.set(quote.product.id, quote.product);
  }
  let discount = 0;
  const combos = activePromotions(promotions).filter((promotion) => promotion.kind === 'combo').sort((first, second) => first.id.localeCompare(second.id));
  for (const combo of combos) {
    if (combo.promotion_products.length === 0) continue;
    const bundles = Math.min(...combo.promotion_products.map((item) => Math.floor((available.get(item.product_id) ?? 0) / item.quantity)));
    if (bundles <= 0) continue;
    const baseCents = combo.promotion_products.reduce((sum, item) => {
      const product = products.get(item.product_id);
      return product ? sum + amountForQuantity(getPromotionalPrice(product, promotions), item.quantity, product.unit) : sum;
    }, 0);
    if (baseCents <= combo.value) continue;
    discount += bundles * (baseCents - combo.value);
    for (const item of combo.promotion_products) available.set(item.product_id, (available.get(item.product_id) ?? 0) - bundles * item.quantity);
  }
  return Math.min(discount, lines.reduce((sum, line) => sum + line.baseCents, 0));
}

export function quoteBasket(lines: readonly BasketLine[], products: readonly Product[], promotions: readonly Promotion[], settings: StoreSettings): BasketQuote {
  const quoted = lines.map((line) => quoteLine(line, products.find((product) => product.id === line.product_id), promotions, settings));
  const errors = quoted.flatMap((line) => line.errors);
  const quantities = new Map<string, number>();
  for (const line of lines) quantities.set(line.product_id, (quantities.get(line.product_id) ?? 0) + line.quantity);
  for (const [productId, quantity] of quantities) {
    const product = products.find((item) => item.id === productId);
    if (product?.track_stock && quantity > (product.stock_quantity ?? 0)) errors.push(`Insufficient stock for ${product.name}.`);
  }
  if (!settings.ordering_enabled) errors.push('Ordering is temporarily paused.');
  const base = quoted.reduce((sum, line) => sum + line.baseCents + line.optionsCents, 0);
  const cooking = quoted.reduce((sum, line) => sum + line.cookingCents, 0);
  const orderCooking = settings.cooking_enabled && settings.cooking_method === 'order' && lines.some((line) => line.preparation === 'braaied') ? settings.cooking_fee_cents : 0;
  const discount = comboDiscount(quoted, promotions);
  return { lines: quoted, productSubtotalCents: base, cookingCents: cooking + orderCooking, orderCookingCents: orderCooking, discountCents: discount, totalCents: base + cooking + orderCooking - discount, errors: [...new Set(errors)] };
}
