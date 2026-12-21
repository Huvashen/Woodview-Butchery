import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { formatRand } from '../../../../shared/formatting/currency';
import { formatQuantity } from '../../../basket/domain/basket-pricing';
import { CatalogueStore } from '../../../catalogue/application/catalogue.store';
import { formatCollectionTime } from '../../domain/collection-time';
import { OrderReceipt, OrderStatus } from '../../domain/order.models';
import { ORDER_REPOSITORY } from '../../domain/order.repository';

const STATUS_LABELS: Record<OrderStatus, string> = { new: 'Order received', confirmed: 'Confirmed', preparing: 'Preparing', ready: 'Ready for collection', completed: 'Completed', cancelled: 'Cancelled', declined: 'Declined' };

@Component({
  selector: 'wb-order-tracking',
  imports: [RouterLink],
  templateUrl: './order-tracking.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderTrackingComponent implements OnInit {
  private readonly repository = inject(ORDER_REPOSITORY);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly store = inject(CatalogueStore);
  protected readonly order = signal<OrderReceipt | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly confirmingCancellation = signal(false);
  protected readonly cancelling = signal(false);
  protected readonly labels = STATUS_LABELS;
  protected readonly formatCollectionTime = formatCollectionTime;
  protected readonly formatRand = formatRand;
  protected readonly formatQuantity = formatQuantity;

  ngOnInit(): void {
    void this.refresh();
    const interval = setInterval(() => { if (!this.cancelling()) void this.refresh(); }, 20_000);
    this.destroyRef.onDestroy(() => clearInterval(interval));
  }

  protected async refresh(): Promise<void> {
    const token = this.route.snapshot.paramMap.get('token');
    if (!token) { this.loading.set(false); return; }
    try {
      this.order.set(await this.repository.trackOrder(token));
      this.error.set('');
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Unable to retrieve the order.');
    } finally { this.loading.set(false); }
  }

  protected async cancel(): Promise<void> {
    const order = this.order();
    if (!order || order.status !== 'new' || this.cancelling()) return;
    this.cancelling.set(true);
    try {
      this.order.set(await this.repository.cancelOrder(order.tracking_token));
      this.error.set('');
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Cancellation was unsuccessful.');
    } finally { this.cancelling.set(false); this.confirmingCancellation.set(false); }
  }
}
