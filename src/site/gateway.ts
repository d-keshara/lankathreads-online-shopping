// Test-mode payment window in the style of PayHere's sandbox. The real build
// redirects to PayHere and trusts only its server-to-server notify call; here
// the page reports the result straight to the store after a short delay.

import { esc, lkr } from './common.ts';

export function payOnline(amount: number, what: string, method: 'card' | 'lankaqr'): Promise<{ ok: boolean; ref?: string }> {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'gw-ov';
    let tab = method;
    const paint = (busy = false) => {
      ov.innerHTML = `<div class="gw" role="dialog" aria-label="Payment">
        <header><b>PayHere</b><span>Sandbox · test payment</span></header>
        <div class="gw-amt"><small>Lanka Threads · ${esc(what)}</small><b>${lkr(amount)}</b></div>
        <div class="row"><button data-m="card" style="${tab === 'card' ? 'border-color:#1A73E8;color:#1A73E8' : ''}">Visa / Mastercard</button><button data-m="lankaqr" style="${tab === 'lankaqr' ? 'border-color:#1A73E8;color:#1A73E8' : ''}">LankaQR</button></div>
        ${tab === 'card'
          ? `<label>Card number<input value="4916 2178 0000 4242" inputmode="numeric"></label><div class="two"><label>Expiry<input value="12/29"></label><label>CVV<input value="123" inputmode="numeric"></label></div>`
          : `<div class="qr"><svg width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="1.4"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 19h2M19 14h2"/></svg>Scan with any banking app (test)</div>`}
        <button class="pay" data-pay ${busy ? 'disabled' : ''}>${busy ? 'Processing…' : `Pay ${lkr(amount)}`}</button>
        <div class="row"><button data-cancel ${busy ? 'disabled' : ''}>Cancel payment</button></div>
        <p class="note">Demo only: no card is charged and nothing leaves this browser.</p>
      </div>`;
    };
    paint();
    ov.addEventListener('click', e => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-m],[data-pay],[data-cancel]');
      if (!t) return;
      if (t.dataset.m) { tab = t.dataset.m as typeof tab; paint(); return; }
      if (t.dataset.cancel !== undefined) { ov.remove(); resolve({ ok: false }); return; }
      paint(true);
      setTimeout(() => { ov.remove(); resolve({ ok: true, ref: `PH${Date.now().toString().slice(-8)}` }); }, 1100);
    });
    document.body.append(ov);
  });
}
