import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { formatRand } from '../../../shared/formatting/currency';
import { formatQuantity } from '../../basket/domain/basket-pricing';
import { CatalogueStore } from '../../catalogue/application/catalogue.store';
import { formatCollectionTime } from '../../orders/domain/collection-time';
import { OrderStatus } from '../../orders/domain/order.models';
import { ADMIN_ORDERS_REPOSITORY, AdminOrder } from '../domain/admin-orders.repository';

const ACTIONS: Record<OrderStatus, { status: OrderStatus; label: string }[]> = {
  new: [
    { status: 'confirmed', label: 'Accept' },
    { status: 'declined', label: 'Decline' },
    { status: 'cancelled', label: 'Cancel' },
  ],
  confirmed: [
    { status: 'preparing', label: 'Mark preparing' },
    { status: 'cancelled', label: 'Cancel' },
  ],
  preparing: [
    { status: 'ready', label: 'Mark ready' },
    { status: 'cancelled', label: 'Cancel' },
  ],
  ready: [
    { status: 'completed', label: 'Complete order' },
    { status: 'cancelled', label: 'Cancel' },
  ],
  completed: [],
  cancelled: [],
  declined: [],
};

@Component({
  selector: 'wb-orders-dashboard',
  imports: [FormsModule, RouterLink],
  templateUrl: './orders-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrdersDashboardComponent implements OnInit {
  private readonly repository = inject(ADMIN_ORDERS_REPOSITORY);
  private readonly catalogue = inject(CatalogueStore);
  private readonly destroy = inject(DestroyRef);
  protected readonly orders = signal<AdminOrder[]>([]);
  protected readonly status = signal('all');
  protected readonly date = signal('');
  protected readonly search = signal('');
  protected readonly selectedId = signal('');
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly pendingAction = signal<OrderStatus | null>(null);
  protected readonly paidAmount = signal<number | null>(null);
  protected readonly soundEnabled = signal(false);
  private audio?: AudioContext;
  private unsubscribe?: () => void;
  private destroyed = false;
  private loaded = false;
  protected readonly actions = ACTIONS;
  protected readonly statuses = Object.keys(ACTIONS) as OrderStatus[];
  protected readonly formatRand = formatRand;
  protected readonly formatQuantity = formatQuantity;
  protected readonly formatTime = formatCollectionTime;
  protected readonly filtered = computed(() =>
    this.orders().filter((order) => {
      const date = new Date(new Date(order.collection_at).getTime() + 7_200_000)
        .toISOString()
        .slice(0, 10);
      const search = this.search().trim().toLowerCase();
      return (
        (this.status() === 'all' || order.status === this.status()) &&
        (!this.date() || date === this.date()) &&
        (!search ||
          `${order.reference} ${order.customer_name} ${order.cellphone}`
            .toLowerCase()
            .includes(search))
      );
    }),
  );
  protected readonly selected = computed(() =>
    this.orders().find((order) => order.id === this.selectedId()),
  );
  protected readonly newCount = computed(
    () => this.orders().filter((order) => order.status === 'new').length,
  );

  ngOnInit(): void {
    void this.catalogue.load();
    void this.refresh();
    void this.repository
      .subscribe(() => {
        void this.refresh();
      })
      .then((unsubscribe) => {
        if (this.destroyed) unsubscribe();
        else this.unsubscribe = unsubscribe;
      })
      .catch(() => undefined);
    const interval = setInterval(() => {
      void this.refresh();
    }, 20_000);
    this.destroy.onDestroy(() => {
      this.destroyed = true;
      clearInterval(interval);
      this.unsubscribe?.();
      void this.audio?.close();
    });
  }

  protected async refresh(): Promise<void> {
    try {
      const orders = await this.repository.list();
      if (
        this.loaded &&
        orders.some(
          (order) =>
            ['new', 'confirmed'].includes(order.status) &&
            !this.orders().some((current) => current.id === order.id),
        ) &&
        this.catalogue.settings()?.audible_alerts
      )
        this.playAlert();
      this.orders.set(orders);
      this.loaded = true;
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Orders could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  protected select(order: AdminOrder): void {
    this.selectedId.set(order.id);
    this.pendingAction.set(null);
    this.error.set('');
  }
  protected requestAction(status: OrderStatus, order: AdminOrder): void {
    this.pendingAction.set(status);
    this.paidAmount.set(status === 'completed' ? order.estimated_total_cents / 100 : null);
  }
  protected async applyAction(): Promise<void> {
    const order = this.selected();
    const status = this.pendingAction();
    if (!order || !status || this.busy()) return;
    const paid = this.paidAmount();
    if (status === 'completed' && (paid === null || !Number.isFinite(paid) || paid < 0)) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.repository.transition(
        order.id,
        status,
        status === 'completed' ? Math.round((paid ?? 0) * 100) : undefined,
      );
      this.pendingAction.set(null);
      await this.refresh();
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Order could not be updated.');
    } finally {
      this.busy.set(false);
    }
  }
  protected async enableSound(): Promise<void> {
    try {
      this.audio ??= new AudioContext();
      await this.audio.resume();
      this.soundEnabled.set(true);
    } catch {
      this.error.set('Sound is unavailable in this browser.');
    }
  }
  private playAlert(): void {
    if (!this.audio || this.audio.state !== 'running') return;
    const oscillator = this.audio.createOscillator();
    const gain = this.audio.createGain();
    oscillator.frequency.value = 660;
    gain.gain.value = 0.12;
    oscillator.connect(gain);
    gain.connect(this.audio.destination);
    oscillator.start();
    oscillator.stop(this.audio.currentTime + 0.3);
  }
}
