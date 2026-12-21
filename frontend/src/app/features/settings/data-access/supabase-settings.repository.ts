import { inject, Injectable } from '@angular/core';
import { SupabaseClientService } from '../../../core/data-access/supabase-client.service';
import { StoreSettings } from '../domain/store-settings.model';
import { SettingsRepository } from '../domain/settings.repository';

@Injectable({ providedIn: 'root' })
export class SupabaseSettingsRepository implements SettingsRepository {
  private readonly connection = inject(SupabaseClientService);

  async getSettings(): Promise<StoreSettings> {
    const client = await this.connection.getClient();
    const { data, error } = await client.from('store_settings').select('*').eq('id', 1).single();
    if (error) throw new Error(error.message);
    return data as StoreSettings;
  }
}
