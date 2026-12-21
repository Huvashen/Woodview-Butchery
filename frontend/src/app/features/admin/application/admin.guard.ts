import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { AdminAuthService } from './admin-auth.service';

export const adminGuard: CanActivateChildFn = async () => {
  const auth = inject(AdminAuthService);
  const router = inject(Router);
  try {
    if (await auth.isAuthorized()) return true;
  } catch {
    /* An unavailable connection also requires sign-in. */
  }
  return router.createUrlTree(['/admin/login']);
};
