export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const nf = new Intl.NumberFormat('de-DE');
export const fmt = (n) => nf.format(n);
export const pct = (x) => `${Math.round((x || 0) * 100)} %`;

/** Formatiert eine Schätzwert-Antwort mit Einheit */
export function fmtValue(q, v) {
  if (v === null || v === undefined) return '—';
  const num = q.isYear ? String(v) : fmt(v);
  return q.unit ? `${num} ${q.unit}` : num;
}

/** Klick-Delegation über data-action */
export function onAction(root, handlers) {
  const listener = (e) => {
    const t = e.target.closest('[data-action]');
    if (!t || !root.contains(t) || t.disabled) return;
    const fn = handlers[t.dataset.action];
    if (fn) fn(t, e);
  };
  root.addEventListener('click', listener);
  return () => root.removeEventListener('click', listener);
}

export function relTime(ts) {
  const diff = Date.now() - ts;
  const min = Math.round(diff / 60000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const h = Math.round(min / 60);
  if (h < 24) return `vor ${h} Std.`;
  const d = Math.round(h / 24);
  if (d === 1) return 'gestern';
  if (d < 7) return `vor ${d} Tagen`;
  return new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
}

/** Zahl hochzählen lassen */
export function animateNumber(el, from, to, duration = 800) {
  if (!el) return;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = fmt(Math.round(from + (to - from) * eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

let toastTimer;
export function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
