import { InjectionToken } from '@angular/core';
import { OrderLineRequest, OrderReceipt, OrderRequest } from './order.models';

export interface OrderRepository {
  getCollectionTimes(items: OrderLineRequest[]): Promise<string[]>;
  placeOrder(request: OrderRequest): Promise<OrderReceipt>;
  trackOrder(token: string): Promise<OrderReceipt | null>;
  cancelOrder(token: string): Promise<OrderReceipt>;
}

export const ORDER_REPOSITORY = new InjectionToken<OrderRepository>('Order repository');
