import { inject, Injectable } from '@angular/core';
import { SupabaseClientService } from '../../../core/data-access/supabase-client.service';
import { Promotion } from '../../catalogue/domain/catalogue.models';
import { StoreSettings } from '../../settings/domain/store-settings.model';
import { AdminSettingsRepository, PromotionDraft } from '../domain/admin-settings.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseAdminSettingsRepository implements AdminSettingsRepository {
  private readonly connection = inject(SupabaseClientService);
  async listPromotions(): Promise<Promotion[]> {
    const client = await this.connection.getClient();
    const { data, error } = await client
      .from('promotions')
      .select('*, promotion_products(product_id,quantity)')
      .order('starts_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data as Promotion[];
  }
  async savePromotion(draft: PromotionDraft, id?: string, version?: number): Promise<string> {
    const client = await this.connection.getClient();
    const { data, error } = await client.rpc('save_promotion', {
      p_promotion: draft,
      p_id: id ?? null,
      p_version: version ?? null,
    });
    if (error) throw new Error(error.message);
    return data as string;
  }
  async getSettings(): Promise<StoreSettings> {
    const client = await this.connection.getClient();
    const { data, error } = await client.from('store_settings').select('*').eq('id', 1).single();
    if (error) throw new Error(error.message);
    return data as StoreSettings;
  }
  async saveSettings(settings: StoreSettings): Promise<StoreSettings> {
    const client = await this.connection.getClient();
    const { id, version, ...draft } = settings;
    const { data, error } = await client
      .from('store_settings')
      .update(draft)
      .eq('id', id)
      .eq('version', version ?? 0)
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('Store settings have changed. Refresh before saving.');
    return data as StoreSettings;
  }
}
