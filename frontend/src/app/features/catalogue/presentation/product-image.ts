import { Product, ProductCategory } from '../domain/catalogue.models';

export const CATEGORY_IMAGES: Record<ProductCategory, string> = {
  'fresh-meat': 'images/fresh-meat.jpg',
  'cooked-meals': 'images/cooked-meals.jpg',
  'braai-packs': 'images/braai-packs.jpg',
};

export function productImage(product: Product): string {
  return product.image_url || CATEGORY_IMAGES[product.category];
}
