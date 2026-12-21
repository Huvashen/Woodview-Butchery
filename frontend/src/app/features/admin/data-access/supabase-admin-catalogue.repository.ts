import { inject, Injectable } from '@angular/core';
import { SupabaseClientService } from '../../../core/data-access/supabase-client.service';
import { Product } from '../../catalogue/domain/catalogue.models';
import { AdminCatalogueRepository, ProductDraft } from '../domain/admin-catalogue.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseAdminCatalogueRepository implements AdminCatalogueRepository {
  private readonly connection = inject(SupabaseClientService);
  async listProducts(): Promise<Product[]> {
    const client = await this.connection.getClient();
    const { data, error } = await client.from('products').select('*').order('name');
    if (error) throw new Error(error.message);
    return data as Product[];
  }
  async getProduct(id: string): Promise<Product> {
    const client = await this.connection.getClient();
    const { data, error } = await client.from('products').select('*').eq('id', id).single();
    if (error) throw new Error(error.message);
    return data as Product;
  }
  async saveProduct(draft: ProductDraft, id?: string, version?: number): Promise<Product> {
    const client = await this.connection.getClient();
    const query = id
      ? client
          .from('products')
          .update(draft)
          .eq('id', id)
          .eq('version', version ?? 0)
      : client.from('products').insert(draft);
    const { data, error } = await query.select().maybeSingle();
    if (error) throw new Error(error.message);
    if (!data)
      throw new Error('This product changed while you were editing it. Refresh and try again.');
    return data as Product;
  }
  async setAvailability(product: Product, available: boolean): Promise<void> {
    const client = await this.connection.getClient();
    const { data, error } = await client
      .from('products')
      .update({ available })
      .eq('id', product.id)
      .eq('version', product.version ?? 0)
      .select('id')
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('This product has changed. Refresh and try again.');
  }
}
