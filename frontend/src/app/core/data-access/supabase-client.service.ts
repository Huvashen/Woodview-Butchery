import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

interface RuntimeConfiguration {
  supabaseUrl: string;
  supabasePublishableKey: string;
}

@Injectable({ providedIn: 'root' })
export class SupabaseClientService {
  private clientPromise?: Promise<SupabaseClient>;

  getClient(): Promise<SupabaseClient> {
    this.clientPromise ??= this.connect().catch((error: unknown) => {
      this.clientPromise = undefined;
      throw error;
    });
    return this.clientPromise;
  }

  private async connect(): Promise<SupabaseClient> {
    const response = await fetch('config.json', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error('Store connection is unavailable. Configure the Supabase project in config.json.');
    }
    const configuration = (await response.json()) as RuntimeConfiguration;
    if (!configuration.supabaseUrl || !configuration.supabasePublishableKey) {
      throw new Error('Store connection is unavailable. Supabase configuration is missing.');
    }
    return createClient(configuration.supabaseUrl, configuration.supabasePublishableKey);
  }
}
