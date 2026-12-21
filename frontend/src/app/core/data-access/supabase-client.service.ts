import { Injectable } from '@angular/core';
import type { SupabaseClient } from '@supabase/supabase-js';

interface RuntimeConfiguration {
  supabaseUrl: string;
  supabasePublishableKey: string;
}

@Injectable({ providedIn: 'root' })
export class SupabaseClientService {
  private clientPromise?: Promise<SupabaseClient>;
  private configurationPromise?: Promise<RuntimeConfiguration | null>;

  async isConfigured(): Promise<boolean> {
    return (await this.getConfiguration()) !== null;
  }

  getClient(): Promise<SupabaseClient> {
    this.clientPromise ??= this.connect().catch((error: unknown) => {
      this.clientPromise = undefined;
      throw error;
    });
    return this.clientPromise;
  }

  private async connect(): Promise<SupabaseClient> {
    const configuration = await this.getConfiguration();
    if (!configuration) {
      throw new Error('Store connection is unavailable. Supabase configuration is missing.');
    }
    const { createClient } = await import('@supabase/supabase-js');
    return createClient(configuration.supabaseUrl, configuration.supabasePublishableKey);
  }

  private getConfiguration(): Promise<RuntimeConfiguration | null> {
    this.configurationPromise ??= this.loadConfiguration().catch((error: unknown) => {
      this.configurationPromise = undefined;
      throw error;
    });
    return this.configurationPromise;
  }

  private async loadConfiguration(): Promise<RuntimeConfiguration | null> {
    const response = await fetch('config.json', { cache: 'no-store' });
    if (response.status === 404 || response.headers.get('content-type')?.includes('text/html')) return null;
    if (!response.ok) throw new Error('Unable to load the store connection configuration.');

    const configuration = (await response.json()) as RuntimeConfiguration;
    if (!configuration.supabaseUrl || !configuration.supabasePublishableKey) {
      throw new Error('Supabase configuration is incomplete.');
    }
    return configuration;
  }
}
