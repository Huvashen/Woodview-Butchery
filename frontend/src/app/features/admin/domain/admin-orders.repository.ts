import { InjectionToken } from '@angular/core';
import {
  Order,
  OrderEvent,
  OrderLineRequest,
  OrderRequest,
  OrderReceipt,
  OrderStatus,
} from '../../orders/domain/order.models';

export interface AdminOrder extends Order {
  order_events: OrderEvent[];
  stock_committed: boolean;
  notification_outbox: Array<{
    id: string;
    audience: 'customer' | 'staff';
    event_key: string;
    status: string;
    last_error: string | null;
  }>;
}

export interface AdminOrdersRepository {
  list(): Promise<AdminOrder[]>;
  get(id: string): Promise<AdminOrder>;
  transition(id: string, status: OrderStatus, paidCents?: number): Promise<void>;
  edit(
    id: string,
    items: OrderLineRequest[],
    instructions: string,
    updatedAt: string,
    expectedTotal: number,
  ): Promise<void>;
  create(request: OrderRequest): Promise<OrderReceipt>;
  subscribe(onChange: () => void): Promise<() => void>;
}

export const ADMIN_ORDERS_REPOSITORY = new InjectionToken<AdminOrdersRepository>(
  'Admin orders repository',
);
