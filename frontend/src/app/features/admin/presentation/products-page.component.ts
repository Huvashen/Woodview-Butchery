import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { formatRand } from '../../../shared/formatting/currency';
import { Product, PRODUCT_CATEGORIES } from '../../catalogue/domain/catalogue.models';
import { productImage } from '../../catalogue/presentation/product-image';
import { formatQuantity } from '../../basket/domain/basket-pricing';
import { ADMIN_CATALOGUE_REPOSITORY } from '../domain/admin-catalogue.repository';

@Component({
  selector: 'wb-admin-products',
  imports: [FormsModule, RouterLink],
  templateUrl: './products-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductsPageComponent implements OnInit {
  private readonly repository = inject(ADMIN_CATALOGUE_REPOSITORY);
  protected readonly products = signal<Product[]>([]);
  protected readonly query = signal('');
  protected readonly category = signal('all');
  protected readonly error = signal('');
  protected readonly loading = signal(true);
  protected readonly busyId = signal('');
  protected readonly categories = PRODUCT_CATEGORIES;
  protected readonly image = productImage;
  protected readonly formatRand = formatRand;
  protected readonly formatQuantity = formatQuantity;
  protected readonly filtered = computed(() =>
    this.products().filter(
      (product) =>
        (this.category() === 'all' || product.category === this.category()) &&
        product.name.toLowerCase().includes(this.query().trim().toLowerCase()),
    ),
  );
  ngOnInit(): void {
    void this.refresh();
  }
  protected async refresh(): Promise<void> {
    this.error.set('');
    this.loading.set(true);
    try {
      this.products.set(await this.repository.listProducts());
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to load products.');
    } finally {
      this.loading.set(false);
    }
  }
  protected async toggle(product: Product): Promise<void> {
    if (this.busyId()) return;
    this.busyId.set(product.id);
    this.error.set('');
    try {
      await this.repository.setAvailability(product, !product.available);
      await this.refresh();
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to update availability.');
    } finally {
      this.busyId.set('');
    }
  }
}
