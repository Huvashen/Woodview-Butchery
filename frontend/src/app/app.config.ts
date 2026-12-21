import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { CATALOGUE_REPOSITORY } from './features/catalogue/domain/catalogue.repository';
import { SupabaseCatalogueRepository } from './features/catalogue/data-access/supabase-catalogue.repository';
import { SETTINGS_REPOSITORY } from './features/settings/domain/settings.repository';
import { SupabaseSettingsRepository } from './features/settings/data-access/supabase-settings.repository';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    { provide: CATALOGUE_REPOSITORY, useExisting: SupabaseCatalogueRepository },
    { provide: SETTINGS_REPOSITORY, useExisting: SupabaseSettingsRepository },
  ]
};
