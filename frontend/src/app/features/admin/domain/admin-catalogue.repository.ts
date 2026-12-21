import { InjectionToken } from '@angular/core';
import { Product } from '../../catalogue/domain/catalogue.models';

export type ProductDraft = Omit<Product, 'id' | 'version'>;

export interface AdminCatalogueRepository {
  listProducts(): Promise<Product[]>;
  getProduct(id: string): Promise<Product>;
  saveProduct(draft: ProductDraft, id?: string, version?: number): Promise<Product>;
  setAvailability(product: Product, available: boolean): Promise<void>;
}

export const ADMIN_CATALOGUE_REPOSITORY = new InjectionToken<AdminCatalogueRepository>(
  'Admin catalogue repository',
);
