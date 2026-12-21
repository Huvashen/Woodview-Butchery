import { inject, Injectable } from '@angular/core';
import { SupabaseClientService } from '../../../core/data-access/supabase-client.service';
import { OrderLineRequest, OrderReceipt, OrderRequest } from '../domain/order.models';
import { OrderRepository } from '../domain/order.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseOrderRepository implements OrderRepository {
  private readonly connection = inject(SupabaseClientService);

  async getCollectionTimes(items: OrderLineRequest[]): Promise<string[]> {
    const client = await this.connection.getClient();
    const { data, error } = await client.rpc('get_collection_times', { p_items: items });
    if (error) throw new Error(error.message);
    return (data ?? []) as string[];
  }

  async placeOrder(request: OrderRequest): Promise<OrderReceipt> {
    const client = await this.connection.getClient();
    const { data, error } = await client.rpc('place_order', { p_request: request });
    if (error) throw new Error(error.message);
    return data as OrderReceipt;
  }

  async trackOrder(token: string): Promise<OrderReceipt | null> {
    const client = await this.connection.getClient();
    const { data, error } = await client.rpc('track_order', { p_token: token });
    if (error) throw new Error(error.message);
    return data as OrderReceipt | null;
  }

  async cancelOrder(token: string): Promise<OrderReceipt> {
    const client = await this.connection.getClient();
    const { data, error } = await client.rpc('cancel_new_order', { p_token: token });
    if (error) throw new Error(error.message);
    return data as OrderReceipt;
  }
}
