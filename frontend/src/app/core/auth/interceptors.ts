import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Observable, catchError, defer, delay, from, of, switchMap, throwError, timer } from 'rxjs';
import { mergeMap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { isApiUrl } from '../api/api';
import { MockApi } from '../mock/mock-api';
import { AuthService } from './auth.service';

const NO_AUTH = ['/auth/login', '/auth/refresh'];

/** Adds the JWT, refreshes it once on expiry, and ends the session when the server rejects it. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isApiUrl(req.url)) return next(req);
  const auth = inject(AuthService);
  const withToken = (r: HttpRequest<unknown>) => {
    const token = auth.accessToken;
    return token && !NO_AUTH.some((p) => r.url.endsWith(p)) ? r.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : r;
  };

  return next(withToken(req)).pipe(
    catchError((e: unknown) => {
      if (!(e instanceof HttpErrorResponse) || e.status !== 401 || NO_AUTH.some((p) => req.url.endsWith(p)) || req.url.endsWith('/auth/logout')) {
        return throwError(() => e);
      }
      const code = (e.error as { code?: string } | null)?.code;
      if (code === 'token_expired') {
        return from(auth.refresh()).pipe(
          switchMap((ok) => {
            if (ok) return next(withToken(req));
            auth.clear('expired');
            return throwError(() => e);
          }),
        );
      }
      auth.clear(code === 'session_revoked' || code === 'account_inactive' ? 'revoked' : 'expired');
      return throwError(() => e);
    }),
  );
};

/** In mock mode, answers /api/* in the browser with simulated latency. */
export const mockApiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!environment.useMockApi || !isApiUrl(req.url)) return next(req);
  const api = inject(MockApi);
  const [min, max] = environment.mockLatency;
  const latency = min + Math.random() * (max - min);
  return timer(latency).pipe(
    mergeMap(
      () =>
        defer(() => {
          try {
            return of(api.handle(req, environment.apiBaseUrl));
          } catch (e) {
            return throwError(() => e);
          }
        }) as Observable<any>,
    ),
  );
};
