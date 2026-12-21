import { inject, Injectable } from '@angular/core';
import { SupabaseClientService } from '../../../core/data-access/supabase-client.service';

@Injectable({ providedIn: 'root' })
export class AdminAuthService {
  private readonly connection = inject(SupabaseClientService);

  async isAuthorized(): Promise<boolean> {
    if (!(await this.connection.isConfigured())) return false;
    const client = await this.connection.getClient();
    const { data: session } = await client.auth.getSession();
    if (!session.session) return false;
    const { data, error } = await client.rpc('is_admin');
    return !error && data === true;
  }

  async signIn(email: string, password: string): Promise<void> {
    const client = await this.connection.getClient();
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    if (!(await this.isAuthorized())) {
      await client.auth.signOut();
      throw new Error('This account does not have administrator access.');
    }
  }

  async signOut(): Promise<void> {
    const client = await this.connection.getClient();
    const { error } = await client.auth.signOut();
    if (error) throw new Error(error.message);
  }
}
