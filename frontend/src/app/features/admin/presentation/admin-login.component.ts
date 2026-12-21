import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminAuthService } from '../application/admin-auth.service';
import { SupabaseClientService } from '../../../core/data-access/supabase-client.service';

@Component({
  selector: 'wb-admin-login',
  imports: [FormsModule, RouterLink],
  templateUrl: './admin-login.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminLoginComponent implements OnInit {
  private readonly auth = inject(AdminAuthService);
  private readonly connection = inject(SupabaseClientService);
  private readonly router = inject(Router);
  protected email = '';
  protected password = '';
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly configured = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.configured.set(await this.connection.isConfigured());
      if (this.configured() && (await this.auth.isAuthorized()))
        await this.router.navigateByUrl('/admin/orders');
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Store connection is unavailable.');
    }
  }

  protected async login(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.signIn(this.email.trim(), this.password);
      await this.router.navigateByUrl('/admin/orders');
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Sign-in failed.');
    } finally {
      this.busy.set(false);
    }
  }
}
