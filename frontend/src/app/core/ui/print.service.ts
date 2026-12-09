import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { APP_NAME, DECISION_SUPPORT_LABEL } from '../config';

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * Prints a document (referral letter, lab request, visit summary) from a hidden frame.
 * Always the light theme, independent of the app's current theme. "Save as PDF" in the
 * print dialog gives the PDF download.
 */
@Injectable({ providedIn: 'root' })
export class PrintService {
  private readonly auth = inject(AuthService);

  print(title: string, bodyHtml: string): void {
    const u = this.auth.user();
    const header = `
      <header class="hd">
        <div>
          <p class="pr">${esc(u?.practiceName || 'General practice')}</p>
          <p class="mu">${esc(u?.practiceAddress ?? '')}</p>
        </div>
        <div class="br"><img src="${new URL('brand/prism-mark-160.png', document.baseURI).href}" alt="" /><span>${esc(APP_NAME)}</span></div>
      </header>`;
    const footer = `<footer class="ft">${esc(u ? `${u.title} ${u.firstName} ${u.lastName}`.trim() : '')} · Printed ${new Date().toLocaleString('en-GB')} · ${esc(DECISION_SUPPORT_LABEL)}</footer>`;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
      <style>
        @page { margin: 18mm 16mm; }
        * { box-sizing: border-box; }
        body { font-family: Nunito, 'Segoe UI', Roboto, Arial, sans-serif; color: #2B1D33; font-size: 12.5pt; line-height: 1.5; margin: 0; }
        .hd { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 12px; border-bottom: 2px solid #D8C3F2; margin-bottom: 22px; }
        .pr { font-weight: 800; color: #4C3370; font-size: 14pt; margin: 0; }
        .mu { color: #6B5F71; margin: 2px 0 0; font-size: 10.5pt; }
        .br { display: flex; align-items: center; gap: 6px; font-weight: 800; color: #4C3370; }
        .br img { height: 26px; }
        h1 { color: #4C3370; font-size: 18pt; margin: 0 0 4px; }
        h2 { color: #4C3370; font-size: 13pt; margin: 18px 0 6px; }
        .meta { color: #6B5F71; font-size: 10.5pt; margin-bottom: 16px; }
        table { width: 100%; border-collapse: collapse; font-size: 11pt; }
        th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #EEE4F8; vertical-align: top; }
        th { color: #6B5F71; font-weight: 700; font-size: 10pt; text-transform: uppercase; letter-spacing: .04em; }
        .letter { white-space: pre-wrap; }
        .pill { display: inline-block; padding: 1px 9px; border-radius: 99px; font-weight: 800; font-size: 10pt; }
        .low { background: #F0E7FA; color: #4C3370; } .moderate { background: #FFE0D3; color: #A8432F; } .high { background: #FF937D; color: #2B1D33; }
        .sig { margin-top: 28px; } .sig img { max-height: 60px; display: block; margin-bottom: 4px; }
        .box { border: 1.5px dashed #D8C3F2; border-radius: 10px; padding: 10px 12px; min-height: 60px; }
        .ft { margin-top: 36px; padding-top: 10px; border-top: 1px solid #EEE4F8; color: #6B5F71; font-size: 9.5pt; }
      </style></head><body>${header}${bodyHtml}${footer}</body></html>`;

    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.open();
    doc.write(html);
    doc.close();
    const go = () => {
      try {
        frame.contentWindow!.focus();
        frame.contentWindow!.print();
      } finally {
        setTimeout(() => frame.remove(), 1500);
      }
    };
    const img = doc.querySelector('img');
    if (img && !img.complete) {
      img.addEventListener('load', go, { once: true });
      img.addEventListener('error', go, { once: true });
    } else {
      setTimeout(go, 50);
    }
  }

  signatureHtml(): string {
    const u = this.auth.user();
    if (!u) return '';
    return `<div class="sig">${u.signatureDataUrl ? `<img src="${u.signatureDataUrl}" alt="Signature" />` : ''}
      <strong>${esc(`${u.title} ${u.firstName} ${u.lastName}`.trim())}</strong><br />${esc(u.specialty)}</div>`;
  }
}
