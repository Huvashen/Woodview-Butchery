import { inject, Injectable } from '@angular/core';
import { SupabaseClientService } from '../../../core/data-access/supabase-client.service';
import {
  OrderLineRequest,
  OrderRequest,
  OrderReceipt,
  OrderStatus,
} from '../../orders/domain/order.models';
import { AdminOrder, AdminOrdersRepository } from '../domain/admin-orders.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseAdminOrdersRepository implements AdminOrdersRepository {
  private readonly connection = inject(SupabaseClientService);

  async list(): Promise<AdminOrder[]> {
    const client = await this.connection.getClient();
    const { data, error } = await client
      .from('orders')
      .select(
        '*, order_items(*), order_events(*), notification_outbox(id,audience,event_key,status,last_error)',
      )
      .order('collection_at');
    if (error) throw new Error(error.message);
    return data as AdminOrder[];
  }
  async get(id: string): Promise<AdminOrder> {
    const client = await this.connection.getClient();
    const { data, error } = await client
      .from('orders')
      .select(
        '*, order_items(*), order_events(*), notification_outbox(id,audience,event_key,status,last_error)',
      )
      .eq('id', id)
      .single();
    if (error) throw new Error(error.message);
    return data as AdminOrder;
  }
  async transition(id: string, status: OrderStatus, paidCents?: number): Promise<void> {
    const client = await this.connection.getClient();
    const { error } = await client.rpc('transition_order', {
      p_order_id: id,
      p_status: status,
      p_actual_paid_cents: paidCents ?? null,
    });
    if (error) throw new Error(error.message);
  }
  async edit(
    id: string,
    items: OrderLineRequest[],
    instructions: string,
    updatedAt: string,
    expectedTotal: number,
  ): Promise<void> {
    const client = await this.connection.getClient();
    const { error } = await client.rpc('edit_order', {
      p_order_id: id,
      p_items: items,
      p_instructions: instructions,
      p_expected_updated_at: updatedAt,
      p_expected_total_cents: expectedTotal,
    });
    if (error) throw new Error(error.message);
  }
  async create(request: OrderRequest): Promise<OrderReceipt> {
    const client = await this.connection.getClient();
    const { data, error } = await client.rpc('place_order', {
      p_request: request,
      p_source: 'manual',
    });
    if (error) throw new Error(error.message);
    return data as OrderReceipt;
  }
  async subscribe(onChange: () => void): Promise<() => void> {
    const client = await this.connection.getClient();
    const channel = client
      .channel('admin-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, onChange)
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }
}
