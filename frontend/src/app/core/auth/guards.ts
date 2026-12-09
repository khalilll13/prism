import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { Role } from '../api/models';
import { ToastService } from '../ui/toast.service';
import { AuthService } from './auth.service';

export function homeFor(role: Role | null): string {
  return role === 'admin' ? '/admin' : '/';
}

/** Every page except sign-in needs a session; a temporary password must be changed first. */
export const authGuard: CanMatchFn = (_route, segments) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const url = '/' + segments.map((s) => s.path).join('/');
  if (!auth.isAuthenticated()) {
    return router.createUrlTree(['/sign-in'], { queryParams: url !== '/' ? { returnUrl: url } : {} });
  }
  if (auth.user()?.mustChangePassword) return router.createUrlTree(['/change-password']);
  return true;
};

/** Session required, but allowed while the password still has to be changed. */
export const sessionGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isAuthenticated() ? true : inject(Router).createUrlTree(['/sign-in']);
};

/** Pages for one role only (admin pages need the admin role; GPs only see clinical pages). */
export function roleGuard(role: Role): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    if (auth.role() === role) return true;
    inject(ToastService).show('You don’t have access to that page.', 'warn');
    return inject(Router).createUrlTree([homeFor(auth.role())]);
  };
}

/** The sign-in page is for signed-out users only. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  if (!auth.isAuthenticated()) return true;
  return inject(Router).createUrlTree([auth.user()?.mustChangePassword ? '/change-password' : homeFor(auth.role())]);
};
