import { esc } from '../core/dom.js';
import { TimeMode } from '../models/models.js';
import { haptics } from '../services/haptics.js';
import { CATEGORIES } from '../data/questions.js';

export function avatar(player, size = 44) {
  return `<span class="avatar" style="--av:${esc(player?.color ?? '#6c4cff')};--s:${size}px">${esc(player?.avatar ?? '🙂')}</span>`;
}

export function topbar({ title = '', back = '#/', right = '' } = {}) {
  return `
  <header class="topbar">
    ${back ? `<a class="icon-btn" href="${back}" aria-label="Zurück">‹</a>` : '<span class="icon-btn ghost"></span>'}
    <h1 class="topbar-title">${title}</h1>
    ${right || '<span class="icon-btn ghost"></span>'}
  </header>`;
}

// ───────────────────────── Zeit-Modus-Auswahl ─────────────────────────
function timeHint(tm) {
  return tm.kind === 'timed'
    ? `⏱️ ${tm.seconds} Sekunden pro Frage. Läuft die Zeit ab, gibt's bei Multiple Choice 0 Punkte – bei Schätzfragen zählt dein Wert, falls du ihn schon verändert hast.`
    : '😌 Kein Countdown – denk in aller Ruhe nach.';
}

export function timePickerHTML(tm) {
  const isCustom = tm.kind === 'timed' && !TimeMode.PRESETS.includes(tm.seconds);
  const chip = (key, label, active) =>
    `<button type="button" class="chip ${active ? 'active' : ''}" data-tm="${key}">${label}</button>`;
  return `
    <div class="chips">
      ${chip('relaxed', '😌 Entspannt', tm.kind === 'relaxed')}
      ${TimeMode.PRESETS.map((s) => chip(String(s), `${s}s`, tm.kind === 'timed' && tm.seconds === s)).join('')}
      ${chip('custom', isCustom ? `✏️ ${tm.seconds}s` : '✏️ Eigene', isCustom)}
    </div>
    <div class="custom-time ${isCustom ? '' : 'hidden'}">
      <input type="range" min="${TimeMode.MIN_SECONDS}" max="${TimeMode.MAX_SECONDS}" step="1" value="${tm.kind === 'timed' ? tm.seconds : 45}" aria-label="Eigene Zeit in Sekunden">
      <output>${tm.kind === 'timed' ? tm.seconds : 45}s</output>
    </div>
    <p class="hint tm-hint">${timeHint(tm)}</p>`;
}

/** Bindet die Auswahl an einen Container; onChange(timeMode) bei jeder Änderung. */
export function bindTimePicker(container, initial, onChange) {
  let tm = TimeMode.normalize(initial);
  const render = () => { container.innerHTML = timePickerHTML(tm); };
  render();
  container.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tm]');
    if (!b) return;
    const k = b.dataset.tm;
    if (k === 'relaxed') tm = TimeMode.relaxed();
    else if (k === 'custom') tm = TimeMode.timed(tm.kind === 'timed' && !TimeMode.PRESETS.includes(tm.seconds) ? tm.seconds : 45);
    else tm = TimeMode.timed(Number(k));
    haptics.selection();
    render();
    onChange(tm);
  });
  container.addEventListener('input', (e) => {
    if (e.target.type !== 'range') return;
    tm = TimeMode.timed(Number(e.target.value));
    container.querySelector('output').textContent = `${tm.seconds}s`;
    const customChip = container.querySelector('[data-tm="custom"]');
    if (customChip) customChip.textContent = `✏️ ${tm.seconds}s`;
    container.querySelector('.tm-hint').textContent = timeHint(tm);
    onChange(tm);
  });
  return () => tm;
}

// ───────────────────────── Bottom Sheet ─────────────────────────
export function openSheet(innerHTML, onMount, onClose) {
  const back = document.createElement('div');
  back.className = 'sheet-backdrop';
  back.innerHTML = `<div class="sheet" role="dialog"><div class="sheet-grip"></div>${innerHTML}</div>`;
  document.body.appendChild(back);
  requestAnimationFrame(() => back.classList.add('open'));
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    onClose?.();
    back.classList.remove('open');
    setTimeout(() => back.remove(), 280);
  };
  back.addEventListener('click', (e) => {
    if (e.target === back || e.target.closest('[data-close]')) close();
  });
  onMount?.(back.querySelector('.sheet'), close);
  return close;
}

export function confirmSheet({ title, text, ok = 'OK', cancel = 'Abbrechen', danger = false }) {
  return new Promise((resolve) => {
    let result = false;
    openSheet(
      `<h2 class="sheet-title">${title}</h2><p class="muted">${text}</p>
       <div class="sheet-actions">
         <button class="btn-secondary" data-close>${cancel}</button>
         <button class="${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${ok}</button>
       </div>`,
      (sheet, close) => {
        sheet.querySelector('[data-ok]').addEventListener('click', () => { result = true; close(); });
      },
      () => resolve(result),
    );
  });
}

// ───────────────────────── Konfetti ─────────────────────────
export function confetti(amount = 90) {
  const host = document.getElementById('confetti');
  if (!host || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#ffd23f', '#ff6b9a', '#6c4cff', '#3dd6ff', '#22c55e', '#ff8a3d'];
  for (let i = 0; i < amount; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = colors[i % colors.length];
    p.style.animationDuration = 1.8 + Math.random() * 1.8 + 's';
    p.style.animationDelay = Math.random() * 0.5 + 's';
    p.style.setProperty('--drift', (Math.random() * 2 - 1) * 120 + 'px');
    p.style.setProperty('--rot', Math.random() * 720 + 'deg');
    if (i % 3 === 0) p.style.borderRadius = '50%';
    host.appendChild(p);
    setTimeout(() => p.remove(), 4200);
  }
}

// ───────────────────────── Kategorie-Auswahl ─────────────────────────

export function categoryLabel(categories) {
  if (!categories?.length) return '🎲 Komplett zufällig';
  if (categories.length === 1) {
    const c = CATEGORIES.find((x) => x.id === categories[0]);
    return c ? `${c.icon} ${c.label}` : '🎲';
  }
  return `${categories.length} Kategorien`;
}

/** Mehrfachauswahl; keine Auswahl = komplett zufällig. onChange(string[]) */
export function bindCategoryPicker(container, initial, onChange) {
  let selected = new Set((initial ?? []).filter((id) => CATEGORIES.some((c) => c.id === id)));
  const render = () => {
    container.innerHTML = `
      <div class="chips cat-chips">
        <button type="button" class="chip cat-random ${selected.size === 0 ? 'active' : ''}" data-cat="__random">🎲 Komplett zufällig</button>
        ${CATEGORIES.map((c) => `<button type="button" class="chip ${selected.has(c.id) ? 'active' : ''}" data-cat="${c.id}">${c.icon} ${c.label}</button>`).join('')}
      </div>
      <p class="hint">${selected.size === 0 ? '🎲 Fragen aus allen Kategorien.' : `✅ Fragen nur aus: ${[...selected].map((id) => CATEGORIES.find((c) => c.id === id).label).join(', ')}`}</p>`;
  };
  render();
  container.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    const id = b.dataset.cat;
    if (id === '__random') selected.clear();
    else if (selected.has(id)) selected.delete(id);
    else selected.add(id);
    haptics.selection();
    render();
    onChange([...selected]);
  });
  return () => [...selected];
}
