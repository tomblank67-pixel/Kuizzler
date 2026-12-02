/**
 * Profil: Rang & Gehirnpunkte, Login-Kalender, Streaks, Punkte-Verlauf, Konto.
 */
import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { accounts, formatCode } from '../services/accounts.js';
import { presence } from '../services/online/presence.js';
import { RANKS, dateKey, addDays, loginBonusFor } from '../services/progression.js';
import { mascot, Mood } from '../ui/mascot.js';
import { avatar, topbar, openSheet, confirmSheet } from '../ui/components.js';
import { esc, fmt, onAction, relTime, toast } from '../core/dom.js';
import { pinPadHTML, bindPinPad } from './login.js';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

/** Kalender der letzten 5 Wochen (Mo–So) */
function calendarHTML(loginDays, dailyDays) {
  const login = new Set(loginDays);
  const daily = new Set(dailyDays);
  const today = dateKey();
  const t = new Date();
  const dow = (t.getDay() + 6) % 7; // Mo = 0
  const start = addDays(today, -(dow + 28));
  const cells = [];
  for (let i = 0; i < 35; i++) {
    const d = addDays(start, i);
    const future = d > today;
    const cls = [login.has(d) ? 'in' : '', daily.has(d) ? 'quiz' : '', d === today ? 'today' : '', future ? 'future' : ''].join(' ');
    cells.push(`<i class="cal-cell ${cls}" title="${d}">${Number(d.slice(8))}</i>`);
  }
  return `
    <div class="cal">
      ${WEEKDAYS.map((w) => `<b>${w}</b>`).join('')}
      ${cells.join('')}
    </div>
    <div class="cal-legend"><span><i class="cal-cell in"></i> eingeloggt</span><span><i class="cal-cell in quiz"></i> + Tagesquiz</span></div>`;
}

export async function ProfileView(el) {
  const account = accounts.active();
  const [p, profile, stats] = await Promise.all([backend.getProgress(), backend.getProfile(), backend.getPlayerStats()]);
  const { rank, next, progress, index } = p.rank;
  const nextBonus = loginBonusFor(p.loginStreak + 1);

  el.innerHTML = `
    ${topbar({ title: 'Mein Profil' })}
    <div class="card profile-hero" style="--rk:${rank.color}">
      ${avatar(profile, 78)}
      <div class="ph-info">
        <h2>${esc(profile.name)}</h2>
        <span class="rank-badge big" style="--rk:${rank.color}">${rank.icon} ${esc(rank.name)}</span>
        <div class="bp-line"><b>${fmt(p.bp)}</b> Gehirnpunkte 🧠</div>
      </div>
    </div>

    <div class="card">
      <div class="rank-progress-head">
        <span>${rank.icon} ${esc(rank.name)}</span>
        <span>${next ? `${next.icon} ${esc(next.name)}` : '🏁 Höchster Rang!'}</span>
      </div>
      <div class="rank-bar big"><i style="width:${Math.round(progress * 100)}%;background:${rank.color}"></i></div>
      <p class="muted small center">${next ? `Noch <b>${fmt(next.min - p.bp)}</b> 🧠 bis zum nächsten Rang` : 'Du bist eine Kuizzler-Legende! 👑'}</p>
      <div class="rank-ladder">
        ${RANKS.map((r, i) => `<span class="rl ${i < index ? 'done' : i === index ? 'now' : ''}" style="--rk:${r.color}" title="${esc(r.name)} ab ${fmt(r.min)} 🧠">${r.icon}</span>`).join('')}
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat card"><b>🔥 ${p.loginStreak}</b><small>Login-Streak</small></div>
      <div class="stat card"><b>📅 ${p.dailyStreak}</b><small>Tagesquiz-Streak</small></div>
      <div class="stat card"><b>${fmt(p.bpWeek)}</b><small>🧠 diese Woche</small></div>
      <div class="stat card"><b>${p.bestLoginStreak}</b><small>Beste Login-Serie</small></div>
      <div class="stat card"><b>${p.bestDailyStreak}</b><small>Beste Quiz-Serie</small></div>
      <div class="stat card"><b>${stats.wins}</b><small>Duell-Siege</small></div>
    </div>

    <h3 class="section-title">Login-Kalender</h3>
    <div class="card">
      ${calendarHTML(p.loginDays, p.dailyDays)}
      <p class="muted small center">Morgen wieder einloggen = <b>+${nextBonus} 🧠</b> Streak-Bonus</p>
    </div>

    <h3 class="section-title">So bekommst du Gehirnpunkte</h3>
    <div class="card how-bp">
      <div>🔥 Täglicher Login: <b>10–60</b> (steigt mit der Serie)</div>
      <div>📅 Tagesquiz: <b>Punkte ÷ 5</b> + Streak-Bonus + 💯 100 für alles richtig</div>
      <div>🎯 Tagesmission: <b>+50</b> je Mission, <b>+75</b> für alle drei</div>
      <div>⚔️ Duell: <b>Punkte ÷ 10</b> + 30 für einen Sieg</div>
      <div>🌐 Online: <b>Punkte ÷ 10</b> + 40 / 20 / 10 für Platz 1 / 2 / 3</div>
      <div>🎉 Party-Runde: <b>+20</b></div>
    </div>

    <h3 class="section-title">Zuletzt verdient</h3>
    <div class="card ledger">
      ${p.ledger.length ? p.ledger.slice(0, 12).map((e) => `
        <div class="ledger-row"><span>${e.icon}</span><span class="lr-text">${esc(e.reason)}<small>${relTime(e.ts)}</small></span><b>+${fmt(e.amount)}</b></div>`).join('')
        : '<p class="muted center">Noch keine Punkte – spiel das Tagesquiz! 📅</p>'}
    </div>

    <h3 class="section-title">Konto</h3>
    <div class="card account-card">
      <div class="acc-line"><span>Freundescode</span><b class="friend-code">${formatCode(account.code)}</b></div>
      <div class="acc-line"><span>Dabei seit</span><b>${new Date(account.createdAt).toLocaleDateString('de-DE')}</b></div>
      <div class="acc-btns">
        <a class="btn-secondary" href="#/friends">🤝 Freunde</a>
        <button class="btn-secondary" data-action="pin">${account.pinHash ? '🔒 PIN ändern' : '🔓 PIN festlegen'}</button>
        <button class="btn-secondary" data-action="backup">💾 Backup</button>
        <a class="btn-secondary" href="#/settings">⚙️ Einstellungen</a>
      </div>
      <button class="btn-danger block" data-action="logout">Abmelden / Konto wechseln</button>
    </div>
  `;

  return onAction(el, {
    pin: () => {
      openSheet(`
        <h2 class="sheet-title">${account.pinHash ? 'Neue PIN' : 'PIN festlegen'}</h2>
        <p class="muted">4 Ziffern – schützt dein Konto, wenn andere das Handy benutzen.</p>
        ${pinPadHTML()}
        ${account.pinHash ? '<button class="btn-secondary block" data-remove-pin>PIN entfernen</button>' : ''}`,
      (sheet, close) => {
        bindPinPad(sheet, async (pin) => {
          await accounts.setPin(account.id, pin);
          haptics.notify('success');
          toast('🔒 PIN gespeichert');
          account.pinHash = 'set';
          el.querySelector('[data-action="pin"]').textContent = '🔒 PIN ändern';
          close();
        });
        sheet.querySelector('[data-remove-pin]')?.addEventListener('click', async () => {
          await accounts.setPin(account.id, null);
          toast('PIN entfernt');
          account.pinHash = null;
          el.querySelector('[data-action="pin"]').textContent = '🔓 PIN festlegen';
          close();
        });
      });
    },
    backup: () => {
      const blob = new Blob([accounts.exportBackup(account.id)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `kuizzler-${account.name}-${dateKey()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('💾 Backup gespeichert – auf einem neuen Handy beim Login importieren');
    },
    logout: async () => {
      const ok = await confirmSheet({ title: 'Abmelden?', text: 'Deine Daten bleiben auf diesem Handy gespeichert. Du kannst dich jederzeit wieder einloggen.', ok: 'Abmelden' });
      if (!ok) return;
      presence.stop();
      accounts.logout();
      location.hash = '#/login';
      location.reload();
    },
  });
}

export { Mood, mascot };
