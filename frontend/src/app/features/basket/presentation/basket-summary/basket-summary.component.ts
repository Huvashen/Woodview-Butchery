import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { BasketQuote } from '../../domain/basket.models';
import { formatRand } from '../../../../shared/formatting/currency';

@Component({
  selector: 'wb-basket-summary',
  templateUrl: './basket-summary.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BasketSummaryComponent {
  readonly quote = input.required<BasketQuote>();
  protected readonly formatRand = formatRand;
}
