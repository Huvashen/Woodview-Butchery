import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatRand } from '../../../../shared/formatting/currency';
import { CatalogueStore } from '../../../catalogue/application/catalogue.store';
import { productImage } from '../../../catalogue/presentation/product-image';
import { BasketStore } from '../../application/basket.store';
import { formatQuantity } from '../../domain/basket-pricing';
import { BasketSummaryComponent } from '../basket-summary/basket-summary.component';

@Component({
  selector: 'wb-basket-page',
  imports: [RouterLink, BasketSummaryComponent],
  templateUrl: './basket-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BasketPageComponent {
  protected readonly basket = inject(BasketStore);
  protected readonly store = inject(CatalogueStore);
  protected readonly formatRand = formatRand;
  protected readonly formatQuantity = formatQuantity;
  protected readonly productImage = productImage;
}
