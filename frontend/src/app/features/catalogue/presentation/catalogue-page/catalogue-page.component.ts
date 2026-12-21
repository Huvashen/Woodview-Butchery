import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Data, RouterLink } from '@angular/router';
import { CatalogueStore } from '../../application/catalogue.store';
import { PRODUCT_CATEGORIES, ProductCategory } from '../../domain/catalogue.models';
import { CATEGORY_IMAGES } from '../product-image';
import { ProductCardComponent } from '../product-card/product-card.component';
import { formatRand } from '../../../../shared/formatting/currency';
import { formatQuantity } from '../../../basket/domain/basket-pricing';

type CatalogueSection = 'home' | 'specials' | ProductCategory;

@Component({
  selector: 'wb-catalogue-page',
  imports: [FormsModule, RouterLink, ProductCardComponent],
  templateUrl: './catalogue-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CataloguePageComponent implements OnInit {
  protected readonly store = inject(CatalogueStore);
  private readonly routeData = toSignal(inject(ActivatedRoute).data, { initialValue: {} as Data });
  protected readonly section = computed(
    () => (this.routeData()['section'] ?? 'home') as CatalogueSection,
  );
  protected readonly categories = PRODUCT_CATEGORIES;
  protected readonly categoryImages = CATEGORY_IMAGES;
  protected readonly search = signal('');
  protected readonly formatRand = formatRand;
  protected readonly formatQuantity = formatQuantity;
  protected readonly comboDeals = computed(() =>
    this.store
      .promotions()
      .filter((promotion) => promotion.kind === 'combo')
      .map((promotion) => ({
        ...promotion,
        items: promotion.promotion_products.map((item) => ({
          ...item,
          product: this.store.products().find((product) => product.id === item.product_id),
        })),
      }))
      .filter((promotion) => promotion.items.every((item) => item.product?.available)),
  );
  ngOnInit(): void {
    void this.store.load();
  }
  protected readonly title = computed(() =>
    this.section() === 'specials'
      ? 'Current specials'
      : (this.categories.find((category) => category.id === this.section())?.label ??
        'All products'),
  );
  protected readonly products = computed(() => {
    const section = this.section();
    const products = section === 'specials' ? this.store.specials() : this.store.products();
    const query = this.search().trim().toLowerCase();
    return products.filter(
      (product) =>
        (section === 'home' || section === 'specials' || product.category === section) &&
        (!query || `${product.name} ${product.description}`.toLowerCase().includes(query)),
    );
  });
}
