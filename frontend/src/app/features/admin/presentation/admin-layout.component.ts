import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AdminAuthService } from '../application/admin-auth.service';

@Component({
  selector: 'wb-admin-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './admin-layout.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminLayoutComponent {
  private readonly auth = inject(AdminAuthService);
  private readonly router = inject(Router);
  protected readonly error = signal('');
  protected async logout(): Promise<void> {
    try {
      await this.auth.signOut();
      await this.router.navigateByUrl('/admin/login');
    } catch (error: unknown) {
      this.error.set(error instanceof Error ? error.message : 'Sign-out failed.');
    }
  }
}
