/**
 * Login / Konto wählen / Konto anlegen / Backup importieren.
 */
import { accounts, ACCOUNT_COLORS } from '../services/accounts.js';
import { haptics } from '../services/haptics.js';
import { PLAYER_AVATARS } from '../data/players.js';
import { mascot, Mood } from '../ui/mascot.js';
import { avatar, openSheet } from '../ui/components.js';
import { esc, onAction, toast } from '../core/dom.js';
import { rankFor } from '../services/progression.js';

const PENDING = 'kuizzler.afterLogin';

/** Nach dem Login zur ursprünglich gewünschten Seite (z. B. Einladungslink) */
function finishLogin() {
  const target = sessionStorage.getItem(PENDING) || '#/';
  sessionStorage.removeItem(PENDING);
  location.hash = target;
  location.reload();
}

export function rememberTarget(hash) {
  if (hash && !hash.startsWith('#/login')) sessionStorage.setItem(PENDING, hash);
}

// ───────────────────────── PIN-Feld ─────────────────────────
export function pinPadHTML() {
  return `
    <div class="pin-dots"><i></i><i></i><i></i><i></i></div>
    <div class="pin-pad">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-pin="${n}">${n}</button>`).join('')}
      <span></span><button type="button" data-pin="0">0</button><button type="button" data-pin="del" aria-label="Löschen">⌫</button>
    </div>`;
}

export function bindPinPad(root, onComplete) {
  let pin = '';
  const dots = root.querySelectorAll('.pin-dots i');
  const draw = () => dots.forEach((d, i) => d.classList.toggle('on', i < pin.length));
  root.querySelector('.pin-pad').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pin]');
    if (!b) return;
    haptics.selection();
    if (b.dataset.pin === 'del') pin = pin.slice(0, -1);
    else if (pin.length < 4) pin += b.dataset.pin;
    draw();
    if (pin.length === 4) {
      const ok = await onComplete(pin);
      if (ok === false) {
        root.querySelector('.pin-dots').classList.add('shake-x');
        haptics.notify('error');
        setTimeout(() => { root.querySelector('.pin-dots')?.classList.remove('shake-x'); pin = ''; draw(); }, 450);
      }
    }
  });
}

/** Gespeicherten Gehirnpunkte-Stand eines Kontos lesen (ohne es zu aktivieren) */
function bpOf(acc) {
  try { return JSON.parse(localStorage.getItem(`kuizzler.v1.acc.${acc.id}`) || '{}').progress?.bp ?? 0; } catch { return 0; }
}

// ───────────────────────── Ansicht ─────────────────────────
export async function LoginView(el) {
  const list = accounts.list();
  const renderChooser = () => {
    el.innerHTML = `
      <div class="login-hero">
        <div class="logo big">Kuizz<span>ler</span></div>
        ${mascot(Mood.HAPPY, { size: 140 })}
        <div class="bubble">${list.length ? 'Wer spielt heute? 🕹️' : 'Willkommen! Leg dir ein Konto an und sammle Gehirnpunkte 🧠'}</div>
      </div>
      ${list.length ? `
        <div class="list">
          ${list.map((a) => {
            const { rank } = rankFor(bpOf(a));
            return `
            <button class="account-row card" data-action="pick" data-id="${a.id}">
              ${avatar(a, 50)}
              <span class="fr-info"><b>${esc(a.name)}</b><small>${rank.icon} ${esc(rank.name)} · ${bpOf(a)} 🧠</small></span>
              <span>${a.pinHash ? '🔒' : ''}</span><span class="chev">›</span>
            </button>`;
          }).join('')}
        </div>` : ''}
      <button class="btn-duel compact" data-action="new"><span class="btn-duel-icon">✨</span><span class="btn-duel-text">Neues Konto erstellen</span></button>
      <label class="btn-secondary block import-btn">📥 Backup importieren<input type="file" accept="application/json,.json" data-import hidden></label>
      <p class="footer-note">Konten werden auf diesem Gerät gespeichert. Mit einem Backup kannst du dein Konto auf ein neues Handy mitnehmen.</p>`;
    el.querySelector('[data-import]').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const acc = accounts.importBackup(await file.text());
        toast(`Willkommen zurück, ${acc.name}!`);
        finishLogin();
      } catch (err) {
        toast(err.message || 'Import fehlgeschlagen');
      }
    });
  };

  const renderCreate = () => {
    let av = PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)];
    let color = ACCOUNT_COLORS[list.length % ACCOUNT_COLORS.length];
    el.innerHTML = `
      <header class="topbar">${list.length ? '<button class="icon-btn" data-action="back" aria-label="Zurück">‹</button>' : '<span class="icon-btn ghost"></span>'}<h1 class="topbar-title">Neues Konto</h1><span class="icon-btn ghost"></span></header>
      <div class="setup-hero">${mascot(Mood.WOW, { size: 90 })}<div class="bubble left">Wie heißt du? Deine Freunde sehen diesen Namen.</div></div>
      <div class="card">
        <label class="field"><span>Name</span><input type="text" maxlength="14" placeholder="z. B. Tom" data-name autocomplete="nickname"></label>
        <p class="card-label" style="margin-top:12px">Avatar</p>
        <div class="avatar-picker">${PLAYER_AVATARS.map((a) => `<button class="av-opt ${a === av ? 'active' : ''}" data-action="av" data-a="${a}">${a}</button>`).join('')}</div>
        <p class="card-label" style="margin-top:12px">Farbe</p>
        <div class="color-picker">${ACCOUNT_COLORS.map((c) => `<button class="col-opt ${c === color ? 'active' : ''}" style="--c:${c}" data-action="color" data-c="${c}" aria-label="Farbe"></button>`).join('')}</div>
        <label class="toggle-row" style="margin-top:14px"><span>🔒 Mit PIN schützen</span><input type="checkbox" data-usepin><i class="toggle"></i></label>
      </div>
      <button class="btn-duel compact" data-action="create"><span class="btn-duel-icon">🚀</span><span class="btn-duel-text">Los geht's!</span></button>`;
    el.querySelector('[data-name]').focus();
    el._create = { get av() { return av; }, set av(v) { av = v; }, get color() { return color; }, set color(v) { color = v; } };
  };

  const doCreate = async (pin) => {
    const name = el.querySelector('[data-name]').value.trim();
    await accounts.create({ name, avatar: el._create.av, color: el._create.color, pin });
    haptics.notify('success');
    finishLogin();
  };

  if (list.length) renderChooser(); else renderCreate();

  return onAction(el, {
    new: () => renderCreate(),
    back: () => renderChooser(),
    av: (t) => { el._create.av = t.dataset.a; el.querySelectorAll('.av-opt').forEach((b) => b.classList.toggle('active', b === t)); haptics.selection(); },
    color: (t) => { el._create.color = t.dataset.c; el.querySelectorAll('.col-opt').forEach((b) => b.classList.toggle('active', b === t)); haptics.selection(); },
    create: async () => {
      const name = el.querySelector('[data-name]').value.trim();
      if (!name) { toast('Bitte gib deinen Namen ein ✏️'); el.querySelector('[data-name]').focus(); return; }
      if (el.querySelector('[data-usepin]').checked) {
        openSheet(`<h2 class="sheet-title">PIN festlegen</h2><p class="muted">4 Ziffern, die du dir merken kannst.</p>${pinPadHTML()}`,
          (sheet) => bindPinPad(sheet, (pin) => doCreate(pin)));
      } else {
        await doCreate(null);
      }
    },
    pick: async (t) => {
      const acc = accounts.list().find((a) => a.id === t.dataset.id);
      if (!acc) return;
      haptics.selection();
      if (!acc.pinHash) { accounts.login(acc.id); finishLogin(); return; }
      openSheet(`<div class="center">${avatar(acc, 60)}</div><h2 class="sheet-title center">Hallo ${esc(acc.name)}!</h2><p class="muted center">Gib deine PIN ein</p>${pinPadHTML()}`,
        (sheet) => bindPinPad(sheet, async (pin) => {
          if (!(await accounts.verifyPin(acc, pin))) return false;
          accounts.login(acc.id);
          finishLogin();
          return true;
        }));
    },
  });
}
