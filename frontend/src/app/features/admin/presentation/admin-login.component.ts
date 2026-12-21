import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AdminAuthService } from '../application/admin-auth.service';

@Component({
  selector: 'wb-admin-login', imports: [FormsModule, RouterLink],
  templateUrl: './admin-login.component.html', changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminLoginComponent {
  private readonly auth = inject(AdminAuthService);
  private readonly router = inject(Router);
  protected email = '';
  protected password = '';
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async login(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try { await this.auth.signIn(this.email.trim(), this.password); await this.router.navigateByUrl('/admin/orders'); }
    catch (error: unknown) { this.error.set(error instanceof Error ? error.message : 'Sign-in failed.'); }
    finally { this.busy.set(false); }
  }
}
