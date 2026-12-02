/**
 * Globale Hinweise: „+45 🧠“-Toasts, Rangaufstieg, Login-Bonus,
 * Freundschaftsanfragen und Raum-Einladungen von Freunden.
 */
import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { presence } from '../services/online/presence.js';
import { onlineSession } from '../services/online/session.js';
import { rankFor, loginBonusFor } from '../services/progression.js';
import { mascot, Mood } from './mascot.js';
import { avatar, openSheet, confetti } from './components.js';
import { esc, fmt, toast } from '../core/dom.js';
import { navigate } from '../core/router.js';

// ───────────────────────── Punkte-Toasts ─────────────────────────
let host;
function rewardToast(r) {
  host ??= Object.assign(document.createElement('div'), { className: 'reward-stack' });
  if (!host.isConnected) document.body.appendChild(host);
  const t = document.createElement('div');
  t.className = 'reward-toast';
  t.innerHTML = `<span>${r.icon}</span><span class="rt-text">${esc(r.reason)}</span><b>+${fmt(r.amount)} 🧠</b>`;
  host.appendChild(t);
  setTimeout(() => t.classList.add('out'), 3200);
  setTimeout(() => t.remove(), 3700);
}

function rankUpSheet(rank) {
  haptics.notify('success');
  confetti(120);
  openSheet(`
    <div class="rankup center">
      ${mascot(Mood.CELEBRATE, { size: 120 })}
      <small>Rangaufstieg!</small>
      <div class="rankup-icon" style="--rk:${rank.color}">${rank.icon}</div>
      <h2>${esc(rank.name)}</h2>
      <p class="muted">Du bist aufgestiegen – weiter so! 🧠</p>
      <button class="btn-primary block" data-close>Yeah! 🎉</button>
    </div>`);
}

let pendingRankUp = null;
window.addEventListener('kuizzler:reward', (e) => {
  const r = e.detail;
  rewardToast(r);
  if (r.rankUp) {
    pendingRankUp = r.rankUp;
    setTimeout(() => { if (pendingRankUp) { rankUpSheet(pendingRankUp); pendingRankUp = null; } }, 1200);
  }
});

// ───────────────────────── Login-Bonus ─────────────────────────
export function showLoginBonus(res) {
  if (!res) return;
  const days = Array.from({ length: 7 }, (_, i) => i + 1);
  const pos = ((res.streak - 1) % 7) + 1;
  openSheet(`
    <div class="center login-bonus">
      ${mascot(Mood.HAPPY, { size: 100 })}
      <h2>${res.streak > 1 ? `🔥 Tag ${res.streak} in Folge!` : '👋 Schön, dass du da bist!'}</h2>
      <p class="muted">Täglicher Login-Bonus</p>
      <div class="lb-week">
        ${days.map((d) => `<div class="lbw ${d < pos ? 'done' : d === pos ? 'now' : ''}"><small>Tag ${d}</small><b>+${loginBonusFor(res.streak - pos + d)}</b></div>`).join('')}
      </div>
      <div class="bonus-big">+${res.bonus} 🧠</div>
      <p class="muted small">Morgen wieder reinschauen: <b>+${loginBonusFor(res.streak + 1)} 🧠</b></p>
      <button class="btn-primary block" data-close>Einsammeln!</button>
    </div>`);
  haptics.notify('success');
  if (res.reward?.rankUp) setTimeout(() => rankUpSheet(res.reward.rankUp), 600);
}

// ───────────────────────── Banner (Anfragen & Einladungen) ─────────────────────────
function banner(html, actions, { timeout = 25000 } = {}) {
  const b = document.createElement('div');
  b.className = 'app-banner';
  b.innerHTML = html;
  document.body.appendChild(b);
  requestAnimationFrame(() => b.classList.add('show'));
  const close = () => { b.classList.remove('show'); setTimeout(() => b.remove(), 300); };
  b.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-b]');
    if (!t) return;
    close();
    await actions[t.dataset.b]?.();
  });
  setTimeout(close, timeout);
  haptics.notify('warning');
}

presence.subscribe(async (type, payload) => {
  if (type === 'request') {
    const c = payload;
    banner(`${avatar(c, 40)}<span class="ab-text"><b>${esc(c.name)}</b> möchte mit dir befreundet sein</span>
      <button class="btn-primary small-btn" data-b="accept">Annehmen</button><button class="icon-btn small" data-b="no">✕</button>`, {
      accept: async () => { await presence.acceptFriend(c.code); toast(`🤝 Du und ${c.name} seid jetzt Freunde!`); },
    });
  }
  if (type === 'accepted') toast(`🤝 ${payload.name} hat deine Anfrage angenommen!`);
  if (type === 'invite') {
    const { card, roomCode } = payload;
    banner(`${avatar(card, 40)}<span class="ab-text"><b>${esc(card.name)}</b> lädt dich zu einer Online-Runde ein 🎮</span>
      <button class="btn-primary small-btn" data-b="join">Beitreten</button><button class="icon-btn small" data-b="no">✕</button>`, {
      join: async () => {
        const [profile, prog] = await Promise.all([backend.getProfile(), backend.getProgress()]);
        onlineSession.end();
        await onlineSession.join(roomCode, { ...profile, rankId: prog.rank.rank.id });
        navigate('/online/room');
      },
    }, { timeout: 45000 });
  }
});

export { rankFor };
