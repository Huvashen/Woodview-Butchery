import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { BasketStore } from '../../../basket/application/basket.store';
import { BasketSummaryComponent } from '../../../basket/presentation/basket-summary/basket-summary.component';
import { CatalogueStore } from '../../../catalogue/application/catalogue.store';
import { formatCollectionTime, previewCollectionTimes } from '../../domain/collection-time';
import { OrderRequest } from '../../domain/order.models';
import { ORDER_REPOSITORY } from '../../domain/order.repository';

@Component({
  selector: 'wb-checkout-page',
  imports: [FormsModule, RouterLink, BasketSummaryComponent],
  templateUrl: './checkout-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutPageComponent implements OnInit {
  protected readonly basket = inject(BasketStore);
  protected readonly store = inject(CatalogueStore);
  private readonly repository = inject(ORDER_REPOSITORY);
  private readonly router = inject(Router);
  private attempt?: { fingerprint: string; id: string };
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly instructions = signal('');
  protected readonly whatsappOptIn = signal(false);
  protected readonly collectionAsap = signal(true);
  protected readonly selectedSlot = signal('');
  protected readonly slots = signal<string[]>([]);
  protected readonly loading = signal(true);
  protected readonly submitting = signal(false);
  protected readonly error = signal('');
  protected readonly formatCollectionTime = formatCollectionTime;
  protected readonly valid = computed(() => this.name().trim().length > 0 && /^\+?[0-9]{9,15}$/.test(this.phone().replace(/[ ()-]/g, '')) && this.slots().length > 0 && (this.collectionAsap() || this.slots().includes(this.selectedSlot())) && this.basket.count() > 0 && this.basket.quote()?.errors.length === 0);

  ngOnInit(): void { void this.loadTimes(); }

  protected async loadTimes(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      await this.store.load();
      const settings = this.store.settings();
      if (!settings || this.basket.count() === 0) return;
      const items = this.basket.getRequests();
      const slots = this.store.preview() ? previewCollectionTimes(settings, items, this.store.products()) : await this.repository.getCollectionTimes(items);
      this.slots.set(slots);
      this.selectedSlot.set(slots[0] ?? '');
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Collection times could not be loaded.');
    } finally { this.loading.set(false); }
  }

  protected async submit(): Promise<void> {
    const quote = this.basket.quote();
    if (!quote || !this.valid() || this.submitting() || this.store.preview()) return;
    this.submitting.set(true);
    this.error.set('');
    try {
      const request: Omit<OrderRequest, 'submission_id'> = {
        customer_name: this.name().trim(), cellphone: this.phone().trim(), collection_at: this.collectionAsap() ? null : this.selectedSlot(),
        collection_asap: this.collectionAsap(), instructions: this.instructions().trim(), items: this.basket.getRequests(), expected_total_cents: quote.totalCents, whatsapp_opt_in: this.whatsappOptIn(),
      };
      const submissionId = await this.submissionId(request);
      const receipt = await this.repository.placeOrder({ ...request, submission_id: submissionId });
      this.basket.clear();
      this.attempt = undefined;
      try { sessionStorage.removeItem('woodview-order-attempt'); } catch { /* Storage is optional. */ }
      await this.router.navigate(['/track', receipt.tracking_token]);
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'The order could not be submitted. Please retry.');
    } finally { this.submitting.set(false); }
  }

  private async submissionId(request: Omit<OrderRequest, 'submission_id'>): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(request)));
    const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    if (this.attempt?.fingerprint === fingerprint) return this.attempt.id;
    const id = crypto.randomUUID();
    this.attempt = { fingerprint, id };
    try {
      const current = JSON.parse(sessionStorage.getItem('woodview-order-attempt') || 'null') as { fingerprint: string; id: string } | null;
      if (current?.fingerprint === fingerprint) {
        this.attempt = current;
        return current.id;
      }
      sessionStorage.setItem('woodview-order-attempt', JSON.stringify(this.attempt));
    } catch { /* The current request can still be submitted. */ }
    return id;
  }
}
