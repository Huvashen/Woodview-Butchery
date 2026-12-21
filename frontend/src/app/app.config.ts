import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { CATALOGUE_REPOSITORY } from './features/catalogue/domain/catalogue.repository';
import { SupabaseCatalogueRepository } from './features/catalogue/data-access/supabase-catalogue.repository';
import { SETTINGS_REPOSITORY } from './features/settings/domain/settings.repository';
import { SupabaseSettingsRepository } from './features/settings/data-access/supabase-settings.repository';
import { ORDER_REPOSITORY } from './features/orders/domain/order.repository';
import { SupabaseOrderRepository } from './features/orders/data-access/supabase-order.repository';
import { ADMIN_ORDERS_REPOSITORY } from './features/admin/domain/admin-orders.repository';
import { SupabaseAdminOrdersRepository } from './features/admin/data-access/supabase-admin-orders.repository';
import { ADMIN_CATALOGUE_REPOSITORY } from './features/admin/domain/admin-catalogue.repository';
import { SupabaseAdminCatalogueRepository } from './features/admin/data-access/supabase-admin-catalogue.repository';
import { ADMIN_SETTINGS_REPOSITORY } from './features/admin/domain/admin-settings.repository';
import { SupabaseAdminSettingsRepository } from './features/admin/data-access/supabase-admin-settings.repository';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    { provide: CATALOGUE_REPOSITORY, useExisting: SupabaseCatalogueRepository },
    { provide: SETTINGS_REPOSITORY, useExisting: SupabaseSettingsRepository },
    { provide: ORDER_REPOSITORY, useExisting: SupabaseOrderRepository },
    { provide: ADMIN_ORDERS_REPOSITORY, useExisting: SupabaseAdminOrdersRepository },
    { provide: ADMIN_CATALOGUE_REPOSITORY, useExisting: SupabaseAdminCatalogueRepository },
    { provide: ADMIN_SETTINGS_REPOSITORY, useExisting: SupabaseAdminSettingsRepository },
  ],
};
