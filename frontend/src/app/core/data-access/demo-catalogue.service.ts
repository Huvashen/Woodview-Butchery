import { Injectable } from '@angular/core';
import { Catalogue } from '../../features/catalogue/domain/catalogue.models';
import { StoreSettings } from '../../features/settings/domain/store-settings.model';

interface DemoCatalogue extends Catalogue {
  settings: StoreSettings;
}

@Injectable({ providedIn: 'root' })
export class DemoCatalogueService {
  private cataloguePromise?: Promise<DemoCatalogue>;

  getCatalogue(): Promise<DemoCatalogue> {
    this.cataloguePromise ??= this.load().catch((error: unknown) => {
      this.cataloguePromise = undefined;
      throw error;
    });
    return this.cataloguePromise;
  }

  private async load(): Promise<DemoCatalogue> {
    const response = await fetch('demo-catalogue.json');
    if (!response.ok) throw new Error('Unable to load the sample catalogue.');
    const catalogue = (await response.json()) as DemoCatalogue;
    // Preview promotions remain current when browsing the sample menu.
    const now = new Date();
    const expiry = new Date(now.getTime() + 14 * 86_400_000);
    return {
      ...catalogue,
      promotions: catalogue.promotions.map((promotion) => ({
        ...promotion,
        starts_at: now.toISOString(),
        ends_at: expiry.toISOString(),
      })),
    };
  }
}
