import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatRand } from '../../../../shared/formatting/currency';
import { Product, Promotion } from '../../domain/catalogue.models';
import { getPromotionalPrice, isProductOrderable } from '../../domain/catalogue-pricing';
import { productImage } from '../product-image';

@Component({
  selector: 'wb-product-card',
  imports: [RouterLink],
  templateUrl: './product-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductCardComponent {
  readonly product = input.required<Product>();
  readonly promotions = input<Promotion[]>([]);
  protected readonly image = computed(() => productImage(this.product()));
  protected readonly price = computed(() => getPromotionalPrice(this.product(), this.promotions()));
  protected readonly available = computed(() => isProductOrderable(this.product()));
  protected readonly formatRand = formatRand;
}
