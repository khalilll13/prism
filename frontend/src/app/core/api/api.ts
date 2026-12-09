import { HttpErrorResponse } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { ApiError } from './models';

export function apiUrl(path: string): string {
  return `${environment.apiBaseUrl}${path.startsWith('/') ? path : '/' + path}`;
}

export function isApiUrl(url: string): boolean {
  return url.startsWith(environment.apiBaseUrl);
}

/** Normalise any HTTP failure into the ApiError shape the UI shows. */
export function toApiError(e: unknown): ApiError {
  if (e instanceof HttpErrorResponse) {
    const body = e.error as Partial<ApiError> | null;
    if (body && typeof body === 'object' && body.code) {
      return { status: e.status, code: body.code, message: body.message ?? 'Request failed.', details: body.details };
    }
    if (e.status === 0) return { status: 0, code: 'network', message: 'Cannot reach the server. Check your connection and try again.' };
    return { status: e.status, code: 'http_' + e.status, message: 'Something went wrong. Please try again.' };
  }
  return { status: 0, code: 'unknown', message: 'Something went wrong. Please try again.' };
}
