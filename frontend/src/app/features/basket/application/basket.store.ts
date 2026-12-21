import { computed, inject, Injectable, signal } from '@angular/core';
import { CatalogueStore } from '../../catalogue/application/catalogue.store';
import { OrderLineRequest } from '../../orders/domain/order.models';
import { BasketLine } from '../domain/basket.models';
import { quoteBasket } from '../domain/basket-pricing';

const STORAGE_KEY = 'woodview-basket-v1';

@Injectable({ providedIn: 'root' })
export class BasketStore {
  private readonly catalogue = inject(CatalogueStore);
  private readonly state = signal<BasketLine[]>(this.restore());
  readonly lines = this.state.asReadonly();
  readonly count = computed(() => this.lines().length);
  readonly quote = computed(() => {
    const settings = this.catalogue.settings();
    return settings ? quoteBasket(this.lines(), this.catalogue.products(), this.catalogue.promotions(), settings) : null;
  });

  upsert(request: OrderLineRequest, existingId?: string): void {
    const line: BasketLine = { ...request, id: existingId || crypto.randomUUID() };
    this.update(existingId ? this.lines().map((item) => item.id === existingId ? line : item) : [...this.lines(), line]);
  }

  remove(id: string): void {
    this.update(this.lines().filter((line) => line.id !== id));
  }

  clear(): void {
    this.update([]);
  }

  getRequests(): OrderLineRequest[] {
    return this.lines().map(({ id: _id, ...request }) => request);
  }

  private update(lines: BasketLine[]): void {
    this.state.set(lines);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(lines)); } catch { /* The in-memory basket remains usable. */ }
  }

  private restore(): BasketLine[] {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (!Array.isArray(value)) return [];
      return value.filter((line): line is BasketLine => line && typeof line.id === 'string' && typeof line.product_id === 'string' && Number.isInteger(line.quantity) && ['raw', 'braaied', 'meal'].includes(line.preparation) && Array.isArray(line.options) && line.options.every((option: unknown) => !!option && typeof option === 'object' && 'option_id' in option && 'choice_id' in option && typeof option.option_id === 'string' && typeof option.choice_id === 'string') && typeof line.instructions === 'string');
    } catch {
      return [];
    }
  }
}
