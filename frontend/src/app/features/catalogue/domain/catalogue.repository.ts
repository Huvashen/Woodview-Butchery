import { InjectionToken } from '@angular/core';
import { Catalogue, Product, Promotion } from './catalogue.models';

export interface CatalogueRepository {
  getCatalogue(): Promise<Catalogue>;
  getProducts(): Promise<Product[]>;
  getPromotions(): Promise<Promotion[]>;
}

export const CATALOGUE_REPOSITORY = new InjectionToken<CatalogueRepository>('Catalogue repository');
