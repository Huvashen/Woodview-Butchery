import { InjectionToken } from '@angular/core';
import { Promotion } from '../../catalogue/domain/catalogue.models';
import { StoreSettings } from '../../settings/domain/store-settings.model';

export type PromotionDraft = Omit<Promotion, 'id' | 'version'>;
export interface AdminSettingsRepository {
  listPromotions(): Promise<Promotion[]>;
  savePromotion(draft: PromotionDraft, id?: string, version?: number): Promise<string>;
  getSettings(): Promise<StoreSettings>;
  saveSettings(settings: StoreSettings): Promise<StoreSettings>;
}
export const ADMIN_SETTINGS_REPOSITORY = new InjectionToken<AdminSettingsRepository>(
  'Admin settings repository',
);
