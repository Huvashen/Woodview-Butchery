import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { formatRand } from '../../../../shared/formatting/currency';
import { BasketStore } from '../../../basket/application/basket.store';
import { formatQuantity, quoteBasket, quoteLine } from '../../../basket/domain/basket-pricing';
import { BasketLine } from '../../../basket/domain/basket.models';
import { SelectedOption } from '../../../orders/domain/order.models';
import { CatalogueStore } from '../../application/catalogue.store';
import { Preparation } from '../../domain/catalogue.models';
import { getPromotionalPrice, isProductOrderable } from '../../domain/catalogue-pricing';
import { productImage } from '../product-image';

@Component({
  selector: 'wb-product-page',
  imports: [RouterLink, FormsModule],
  templateUrl: './product-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductPageComponent {
  protected readonly store = inject(CatalogueStore);
  private readonly basket = inject(BasketStore);
  private readonly router = inject(Router);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap);
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap);
  protected readonly product = computed(() => this.store.findProduct(this.params()?.get('slug') ?? ''));
  protected readonly editingId = computed(() => this.query()?.get('edit') ?? undefined);
  protected readonly quantity = signal(1);
  protected readonly preparation = signal<Preparation>('raw');
  protected readonly selectedOptions = signal<SelectedOption[]>([]);
  protected readonly instructions = signal('');
  protected readonly formattingQuantity = formatQuantity;
  protected readonly formatRand = formatRand;
  protected readonly productImage = productImage;
  protected readonly isProductOrderable = isProductOrderable;
  protected readonly price = computed(() => {
    const product = this.product();
    return product ? getPromotionalPrice(product, this.store.promotions()) : 0;
  });

  protected readonly optionGroups = computed(() => this.product()?.options.filter((option) => option.preparations.includes(this.preparation())) ?? []);
  protected readonly selection = computed<BasketLine | null>(() => {
    const product = this.product();
    return product ? { id: this.editingId() ?? 'draft', product_id: product.id, quantity: this.quantity(), preparation: this.preparation(), options: this.selectedOptions(), instructions: this.instructions().trim() } : null;
  });
  protected readonly estimate = computed(() => {
    const selection = this.selection();
    const settings = this.store.settings();
    return selection && settings ? quoteLine(selection, this.product(), this.store.promotions(), settings) : null;
  });
  protected readonly errors = computed(() => {
    const selection = this.selection();
    const settings = this.store.settings();
    if (!selection || !settings) return ['The product is unavailable.'];
    const existing = this.basket.lines().filter((line) => line.id !== this.editingId());
    return quoteBasket([...existing, selection], this.store.products(), this.store.promotions(), settings).errors;
  });

  constructor() {
    effect(() => {
      const product = this.product();
      if (!product) return;
      const existing = this.basket.lines().find((line) => line.id === this.editingId() && line.product_id === product.id);
      this.quantity.set(existing?.quantity ?? product.quantity_presets[0] ?? product.min_quantity);
      this.preparation.set(existing?.preparation ?? (product.category === 'cooked-meals' ? 'meal' : 'raw'));
      this.selectedOptions.set(existing?.options ?? []);
      this.instructions.set(existing?.instructions ?? '');
    });
  }

  protected choosePreparation(preparation: Preparation): void {
    this.preparation.set(preparation);
    const allowed = this.optionGroups().map((group) => group.id);
    this.selectedOptions.update((options) => options.filter((option) => allowed.includes(option.option_id)));
  }

  protected optionValue(optionId: string): string {
    return this.selectedOptions().find((option) => option.option_id === optionId)?.choice_id ?? '';
  }

  protected selectOption(optionId: string, choiceId: string): void {
    const remaining = this.selectedOptions().filter((option) => option.option_id !== optionId);
    this.selectedOptions.set(choiceId ? [...remaining, { option_id: optionId, choice_id: choiceId }] : remaining);
  }

  protected addToBasket(): void {
    const selection = this.selection();
    if (!selection || this.errors().length > 0) return;
    const { id: _id, ...request } = selection;
    const existing = this.basket.lines().find((line) => line.id === this.editingId() && line.product_id === selection.product_id);
    this.basket.upsert(request, existing?.id);
    void this.router.navigateByUrl('/basket');
  }
}
