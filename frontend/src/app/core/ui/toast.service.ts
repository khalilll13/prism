import { Injectable, signal } from '@angular/core';

export type ToastTone = 'success' | 'info' | 'warn' | 'error';
export interface Toast {
  id: number;
  text: string;
  tone: ToastTone;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private seq = 0;
  readonly toasts = signal<Toast[]>([]);

  show(text: string, tone: ToastTone = 'success', ms = 4500): void {
    const t: Toast = { id: ++this.seq, text, tone };
    this.toasts.update((xs) => [...xs.slice(-3), t]);
    setTimeout(() => this.dismiss(t.id), ms);
  }

  dismiss(id: number): void {
    this.toasts.update((xs) => xs.filter((t) => t.id !== id));
  }
}
