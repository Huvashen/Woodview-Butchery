import { Product } from '../../catalogue/domain/catalogue.models';
import { OrderLineRequest, OrderOptionSnapshot } from '../../orders/domain/order.models';

export interface BasketLine extends OrderLineRequest {
  id: string;
}

export interface BasketLineQuote {
  line: BasketLine;
  product: Product | undefined;
  options: OrderOptionSnapshot[];
  baseCents: number;
  optionsCents: number;
  cookingCents: number;
  subtotalCents: number;
  errors: string[];
}

export interface BasketQuote {
  lines: BasketLineQuote[];
  productSubtotalCents: number;
  cookingCents: number;
  orderCookingCents: number;
  discountCents: number;
  totalCents: number;
  errors: string[];
}
