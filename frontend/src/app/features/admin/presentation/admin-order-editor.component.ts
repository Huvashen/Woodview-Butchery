import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { formatRand } from '../../../shared/formatting/currency';
import { BasketLine } from '../../basket/domain/basket.models';
import { formatQuantity, quoteBasket } from '../../basket/domain/basket-pricing';
import { BasketSummaryComponent } from '../../basket/presentation/basket-summary/basket-summary.component';
import { CatalogueStore } from '../../catalogue/application/catalogue.store';
import { Preparation, Product } from '../../catalogue/domain/catalogue.models';
import { formatCollectionTime } from '../../orders/domain/collection-time';
import { ORDER_REPOSITORY } from '../../orders/domain/order.repository';
import { ADMIN_ORDERS_REPOSITORY, AdminOrder } from '../domain/admin-orders.repository';

@Component({
  selector: 'wb-admin-order-editor',
  imports: [FormsModule, RouterLink, BasketSummaryComponent],
  templateUrl: './admin-order-editor.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminOrderEditorComponent implements OnInit {
  private readonly repository = inject(ADMIN_ORDERS_REPOSITORY);
  private readonly customerRepository = inject(ORDER_REPOSITORY);
  protected readonly catalogue = inject(CatalogueStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly order = signal<AdminOrder | null>(null);
  protected readonly lines = signal<BasketLine[]>([]);
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly instructions = signal('');
  protected readonly asap = signal(true);
  protected readonly times = signal<string[]>([]);
  protected readonly selectedTime = signal('');
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  private submissionId = crypto.randomUUID();
  private submissionFingerprint = '';
  protected readonly formatRand = formatRand;
  protected readonly formatQuantity = formatQuantity;
  protected readonly formatTime = formatCollectionTime;
  protected readonly products = computed(() =>
    this.catalogue.products().map((product) => {
      const reserved =
        this.order()
          ?.order_items.filter((line) => line.product_id === product.id)
          .reduce((sum, line) => sum + (line.stock_quantity ?? 0), 0) ?? 0;
      return product.track_stock
        ? { ...product, stock_quantity: (product.stock_quantity ?? 0) + reserved }
        : product;
    }),
  );
  protected readonly quote = computed(() => {
    const settings = this.catalogue.settings();
    return settings
      ? quoteBasket(this.lines(), this.products(), this.catalogue.promotions(), {
          ...settings,
          ordering_enabled: this.order() ? true : settings.ordering_enabled,
        })
      : null;
  });

  async ngOnInit(): Promise<void> {
    try {
      const id = this.route.snapshot.paramMap.get('id');
      await this.catalogue.load();
      if (id) {
        const order = await this.repository.get(id);
        this.order.set(order);
        this.name.set(order.customer_name);
        this.phone.set(order.cellphone);
        this.instructions.set(order.instructions);
        this.lines.set(
          order.order_items.map((line) => ({
            id: line.id,
            product_id: line.product_id,
            quantity: line.quantity,
            preparation: line.preparation,
            options: line.options.map(({ option_id, choice_id }) => ({ option_id, choice_id })),
            instructions: line.instructions,
          })),
        );
      }
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to load order editor.');
    } finally {
      this.loading.set(false);
    }
  }
  protected productFor(id: string): Product | undefined {
    return this.products().find((product) => product.id === id);
  }
  protected addLine(): void {
    const product = this.products().find((item) => item.available);
    if (product) this.lines.update((lines) => [...lines, this.defaultLine(product)]);
    this.resetTimes();
  }
  private defaultLine(product: Product, id: string = crypto.randomUUID()): BasketLine {
    return {
      id,
      product_id: product.id,
      quantity: product.quantity_presets[0] ?? product.min_quantity,
      preparation: product.category === 'cooked-meals' ? 'meal' : 'raw',
      instructions: '',
      options: [],
    };
  }
  protected changeProduct(id: string, productId: string): void {
    const product = this.productFor(productId);
    if (product)
      this.lines.update((lines) =>
        lines.map((line) => (line.id === id ? this.defaultLine(product, id) : line)),
      );
    this.resetTimes();
  }
  protected patch(id: string, changes: Partial<BasketLine>): void {
    this.lines.update((lines) =>
      lines.map((line) => (line.id === id ? { ...line, ...changes } : line)),
    );
    this.resetTimes();
  }
  protected changePreparation(line: BasketLine, preparation: Preparation): void {
    this.patch(line.id, { preparation, options: [] });
  }
  protected optionValue(line: BasketLine, option: string): string {
    return line.options.find((choice) => choice.option_id === option)?.choice_id ?? '';
  }
  protected changeOption(line: BasketLine, option: string, choice: string): void {
    const options = line.options.filter((selected) => selected.option_id !== option);
    this.patch(line.id, {
      options: choice ? [...options, { option_id: option, choice_id: choice }] : options,
    });
  }
  protected removeLine(id: string): void {
    this.lines.update((lines) => lines.filter((line) => line.id !== id));
    this.resetTimes();
  }
  private resetTimes(): void {
    this.times.set([]);
    this.selectedTime.set('');
  }
  protected async loadTimes(): Promise<void> {
    this.error.set('');
    try {
      const times = await this.customerRepository.getCollectionTimes(
        this.lines().map(({ id: _id, ...line }) => line),
      );
      this.times.set(times);
      this.selectedTime.set(times[0] ?? '');
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to load collection times.');
    }
  }
  protected async save(): Promise<void> {
    const quote = this.quote();
    if (this.busy() || !quote || quote.errors.length || !this.lines().length) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const items = this.lines().map(({ id: _id, ...line }) => line);
      const order = this.order();
      if (order)
        await this.repository.edit(
          order.id,
          items,
          this.instructions(),
          order.updated_at,
          quote.totalCents,
        );
      else {
        const request = {
          customer_name: this.name().trim(),
          cellphone: this.phone().trim(),
          collection_asap: this.asap(),
          collection_at: this.asap() ? null : this.selectedTime(),
          instructions: this.instructions(),
          items,
          expected_total_cents: quote.totalCents,
        };
        const fingerprint = JSON.stringify(request);
        if (fingerprint !== this.submissionFingerprint) {
          this.submissionFingerprint = fingerprint;
          this.submissionId = crypto.randomUUID();
        }
        await this.repository.create({ ...request, submission_id: this.submissionId });
      }
      await this.router.navigateByUrl('/admin/orders');
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to save order.');
    } finally {
      this.busy.set(false);
    }
  }
}
