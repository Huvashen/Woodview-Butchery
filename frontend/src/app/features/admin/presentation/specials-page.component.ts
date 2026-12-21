import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { formatRand } from '../../../shared/formatting/currency';
import { Product, Promotion, PromotionKind } from '../../catalogue/domain/catalogue.models';
import { formatCollectionTime } from '../../orders/domain/collection-time';
import { ADMIN_CATALOGUE_REPOSITORY } from '../domain/admin-catalogue.repository';
import { ADMIN_SETTINGS_REPOSITORY, PromotionDraft } from '../domain/admin-settings.repository';

function localDatetime(value: string): string {
  return new Date(new Date(value).getTime() + 7_200_000).toISOString().slice(0, 16);
}

@Component({
  selector: 'wb-specials-page',
  imports: [FormsModule],
  templateUrl: './specials-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpecialsPageComponent implements OnInit {
  private readonly repository = inject(ADMIN_SETTINGS_REPOSITORY);
  private readonly catalogue = inject(ADMIN_CATALOGUE_REPOSITORY);
  protected readonly promotions = signal<Promotion[]>([]);
  protected readonly products = signal<Product[]>([]);
  protected readonly original = signal<Promotion | null>(null);
  protected readonly draft = signal<PromotionDraft | null>(null);
  protected readonly starts = signal('');
  protected readonly ends = signal('');
  protected readonly error = signal('');
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly formatRand = formatRand;
  protected readonly formatTime = formatCollectionTime;
  ngOnInit(): void {
    void this.load();
  }
  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [promotions, products] = await Promise.all([
        this.repository.listPromotions(),
        this.catalogue.listProducts(),
      ]);
      this.promotions.set(promotions);
      this.products.set(products);
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to load specials.');
    } finally {
      this.loading.set(false);
    }
  }
  protected status(promotion: Promotion): string {
    if (!promotion.enabled) return 'Disabled';
    const now = Date.now();
    if (Date.parse(promotion.ends_at) < now) return 'Expired';
    if (Date.parse(promotion.starts_at) > now) return 'Upcoming';
    return 'Current';
  }
  protected startNew(): void {
    const now = new Date();
    this.original.set(null);
    this.draft.set({
      name: '',
      kind: 'fixed',
      value: 0,
      starts_at: now.toISOString(),
      ends_at: new Date(now.getTime() + 7 * 86_400_000).toISOString(),
      enabled: true,
      promotion_products: [],
    });
    this.starts.set(localDatetime(now.toISOString()));
    this.ends.set(localDatetime(new Date(now.getTime() + 7 * 86_400_000).toISOString()));
    this.error.set('');
  }
  protected edit(promotion: Promotion): void {
    this.original.set(promotion);
    const { id: _id, version: _version, ...draft } = promotion;
    this.draft.set(draft);
    this.starts.set(localDatetime(promotion.starts_at));
    this.ends.set(localDatetime(promotion.ends_at));
    this.error.set('');
  }
  protected patch(changes: Partial<PromotionDraft>): void {
    this.draft.update((current) => (current ? { ...current, ...changes } : current));
  }
  protected changeKind(kind: PromotionKind): void {
    this.patch({ kind, value: kind === 'percentage' ? 10 : 0 });
  }
  protected checked(id: string): boolean {
    return !!this.draft()?.promotion_products.some((line) => line.product_id === id);
  }
  protected quantity(id: string): number {
    return this.draft()?.promotion_products.find((line) => line.product_id === id)?.quantity ?? 1;
  }
  protected toggleProduct(product: Product, checked: boolean): void {
    const current = this.draft();
    if (!current) return;
    this.patch({
      promotion_products: checked
        ? [
            ...current.promotion_products,
            { product_id: product.id, quantity: product.min_quantity },
          ]
        : current.promotion_products.filter((line) => line.product_id !== product.id),
    });
  }
  protected setQuantity(id: string, quantity: number): void {
    const current = this.draft();
    if (current)
      this.patch({
        promotion_products: current.promotion_products.map((line) =>
          line.product_id === id ? { ...line, quantity } : line,
        ),
      });
  }
  protected setValue(value: number): void {
    this.patch({ value: Math.round(this.draft()?.kind === 'percentage' ? value : value * 100) });
  }
  protected async save(): Promise<void> {
    const draft = this.draft();
    if (!draft || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const starts = new Date(this.starts() + ':00+02:00');
      const ends = new Date(this.ends() + ':00+02:00');
      if (
        !draft.name.trim() ||
        !draft.promotion_products.length ||
        !Number.isFinite(starts.getTime()) ||
        !Number.isFinite(ends.getTime()) ||
        ends <= starts
      )
        throw new Error('Enter a valid name, products and date range.');
      await this.repository.savePromotion(
        { ...draft, starts_at: starts.toISOString(), ends_at: ends.toISOString() },
        this.original()?.id,
        this.original()?.version,
      );
      this.draft.set(null);
      await this.load();
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to save promotion.');
    } finally {
      this.busy.set(false);
    }
  }
}
