import { inject, Injectable } from '@angular/core';
import { SupabaseClientService } from '../../../core/data-access/supabase-client.service';
import { DemoCatalogueService } from '../../../core/data-access/demo-catalogue.service';
import { Catalogue, Product, Promotion } from '../domain/catalogue.models';
import { CatalogueRepository } from '../domain/catalogue.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseCatalogueRepository implements CatalogueRepository {
  private readonly connection = inject(SupabaseClientService);
  private readonly demo = inject(DemoCatalogueService);

  async getCatalogue(): Promise<Catalogue> {
    const [products, promotions] = await Promise.all([this.getProducts(), this.getPromotions()]);
    return { products, promotions };
  }

  async getProducts(): Promise<Product[]> {
    if (!(await this.connection.isConfigured())) return (await this.demo.getCatalogue()).products;
    const client = await this.connection.getClient();
    const { data, error } = await client.from('products').select('*').order('name');
    if (error) throw new Error(error.message);
    return data as Product[];
  }

  async getPromotions(): Promise<Promotion[]> {
    if (!(await this.connection.isConfigured())) return (await this.demo.getCatalogue()).promotions;
    const client = await this.connection.getClient();
    const { data, error } = await client.from('promotions').select('*, promotion_products(product_id, quantity)').order('starts_at');
    if (error) throw new Error(error.message);
    return data as Promotion[];
  }
}
