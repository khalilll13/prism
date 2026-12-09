import { formatDate } from '@angular/common';
import { Pipe, PipeTransform, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';

export type DateStyle = 'date' | 'datetime' | 'time' | 'day' | 'long';

/** Formats dates with the user's chosen date format (Settings → Preferences). */
@Pipe({ name: 'appDate', pure: false })
export class AppDatePipe implements PipeTransform {
  private readonly auth = inject(AuthService);

  transform(value: string | Date | null | undefined, style: DateStyle = 'date'): string {
    if (!value) return '—';
    const fmt = this.auth.user()?.preferences.dateFormat ?? 'dd MMM yyyy';
    const pattern =
      style === 'time' ? 'HH:mm'
      : style === 'datetime' ? `${fmt}, HH:mm`
      : style === 'day' ? 'EEE d MMM'
      : style === 'long' ? 'EEEE d MMMM y'
      : fmt;
    try {
      return formatDate(value, pattern, 'en-GB');
    } catch {
      return String(value);
    }
  }
}

export function relativeDays(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((a - b) / 86_400_000);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days === -1) return 'tomorrow';
  if (days < 0) return `in ${-days} days`;
  if (days < 31) return `${days} days ago`;
  const months = Math.round(days / 30.4);
  if (months < 12) return `${months} month${months > 1 ? 's' : ''} ago`;
  const years = Math.round(days / 365);
  return `${years} year${years > 1 ? 's' : ''} ago`;
}
