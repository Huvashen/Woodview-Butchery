import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { formatRand } from '../../../../shared/formatting/currency';
import { CatalogueStore } from '../../application/catalogue.store';
import { getPromotionalPrice, isProductOrderable } from '../../domain/catalogue-pricing';
import { productImage } from '../product-image';

@Component({
  selector: 'wb-product-page',
  imports: [RouterLink],
  templateUrl: './product-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductPageComponent {
  protected readonly store = inject(CatalogueStore);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap);
  protected readonly product = computed(() => this.store.findProduct(this.params()?.get('slug') ?? ''));
  protected readonly formatRand = formatRand;
  protected readonly productImage = productImage;
  protected readonly isProductOrderable = isProductOrderable;
  protected readonly price = computed(() => {
    const product = this.product();
    return product ? getPromotionalPrice(product, this.store.promotions()) : 0;
  });
}
