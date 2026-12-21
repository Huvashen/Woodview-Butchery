import { computed, inject, Injectable, signal } from '@angular/core';
import { SupabaseClientService } from '../../../core/data-access/supabase-client.service';
import { SETTINGS_REPOSITORY } from '../../settings/domain/settings.repository';
import { StoreSettings } from '../../settings/domain/store-settings.model';
import { Catalogue, Product } from '../domain/catalogue.models';
import { activePromotions, getPromotionalPrice } from '../domain/catalogue-pricing';
import { CATALOGUE_REPOSITORY } from '../domain/catalogue.repository';

@Injectable({ providedIn: 'root' })
export class CatalogueStore {
  private readonly catalogueRepository = inject(CATALOGUE_REPOSITORY);
  private readonly settingsRepository = inject(SETTINGS_REPOSITORY);
  private readonly connection = inject(SupabaseClientService);
  private readonly catalogue = signal<Catalogue>({ products: [], promotions: [] });
  private readonly settingsState = signal<StoreSettings | null>(null);
  private loadPromise?: Promise<void>;

  readonly products = computed(() => this.catalogue().products.filter((product) => product.active));
  readonly promotions = computed(() => activePromotions(this.catalogue().promotions));
  readonly settings = this.settingsState.asReadonly();
  readonly loading = signal(false);
  readonly error = signal('');
  readonly preview = signal(false);
  readonly specials = computed(() => this.products().filter((product) => getPromotionalPrice(product, this.promotions()) < product.price_cents || this.promotions().some((promotion) => promotion.kind === 'combo' && promotion.promotion_products.some((line) => line.product_id === product.id))));

  load(): Promise<void> {
    this.loadPromise ??= this.refresh().finally(() => { this.loadPromise = undefined; });
    return this.loadPromise;
  }

  findProduct(slug: string): Product | undefined {
    return this.products().find((product) => product.slug === slug);
  }

  private async refresh(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const [catalogue, settings, configured] = await Promise.all([
        this.catalogueRepository.getCatalogue(), this.settingsRepository.getSettings(), this.connection.isConfigured(),
      ]);
      this.catalogue.set(catalogue);
      this.settingsState.set(settings);
      this.preview.set(!configured);
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'The menu could not be loaded. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }
}
