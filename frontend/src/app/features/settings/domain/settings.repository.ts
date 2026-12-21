import { InjectionToken } from '@angular/core';
import { StoreSettings } from './store-settings.model';

export interface SettingsRepository {
  getSettings(): Promise<StoreSettings>;
}

export const SETTINGS_REPOSITORY = new InjectionToken<SettingsRepository>('Settings repository');
