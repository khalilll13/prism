import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { environment } from '../environments/environment';
import { AuthService } from './core/auth/auth.service';
import { authGuard, guestGuard, roleGuard, sessionGuard } from './core/auth/guards';

const gp = [roleGuard('gp')];

export const routes: Routes = [
  {
    path: 'sign-in',
    title: 'Sign in',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/sign-in').then((m) => m.SignIn),
  },
  {
    path: 'change-password',
    title: 'Change password',
    canActivate: [sessionGuard],
    loadComponent: () => import('./features/auth/change-password').then((m) => m.ChangePassword),
  },
  ...(environment.useMockApi
    ? [{ path: 'design', title: 'Design system', loadComponent: () => import('./features/design/design-gallery').then((m) => m.DesignGallery) }]
    : []),
  {
    path: '',
    canMatch: [authGuard],
    loadComponent: () => import('./features/shell/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Home',
        canActivate: [() => (inject(AuthService).role() === 'admin' ? inject(Router).createUrlTree(['/admin']) : true)],
        loadComponent: () => import('./features/home/home').then((m) => m.Home),
      },
      { path: 'patients', title: 'Patients', canActivate: gp, loadComponent: () => import('./features/patients/patient-list').then((m) => m.PatientList) },
      { path: 'patients/new', title: 'New patient', canActivate: gp, loadComponent: () => import('./features/patients/patient-form').then((m) => m.PatientForm) },
      { path: 'patients/:id', title: 'Patient file', canActivate: gp, loadComponent: () => import('./features/patients/patient-file').then((m) => m.PatientFile) },
      { path: 'patients/:id/edit', title: 'Edit patient', canActivate: gp, loadComponent: () => import('./features/patients/patient-form').then((m) => m.PatientForm) },
      { path: 'visits/:id', title: 'Visit', canActivate: gp, loadComponent: () => import('./features/visits/visit-page').then((m) => m.VisitPage) },
      { path: 'referrals', title: 'Referrals', canActivate: gp, loadComponent: () => import('./features/referrals/referral-list').then((m) => m.ReferralList) },
      { path: 'referrals/:id', title: 'Referral', canActivate: gp, loadComponent: () => import('./features/referrals/referral-detail').then((m) => m.ReferralDetail) },
      { path: 'settings', pathMatch: 'full', redirectTo: 'settings/profile' },
      { path: 'settings/:tab', title: 'Account settings', loadComponent: () => import('./features/settings/settings-page').then((m) => m.SettingsPage) },
      { path: 'admin', title: 'Accounts', canActivate: [roleGuard('admin')], loadComponent: () => import('./features/admin/admin-users').then((m) => m.AdminUsers) },
      { path: '**', title: 'Not found', loadComponent: () => import('./features/placeholder/not-found').then((m) => m.NotFound) },
    ],
  },
  { path: '**', redirectTo: 'sign-in' },
];
