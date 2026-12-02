/**
 * Freunde: Liste, Anfragen, hinzufügen (Code / QR / Link), Detailseite mit Bilanz,
 * Einladen in Online-Räume.
 */
import qrcode from '../../vendor/qrcode.mjs';
import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { presence } from '../services/online/presence.js';
import { onlineSession } from '../services/online/session.js';
import { accounts, formatCode, normalizeFriendCode, isValidFriendCode } from '../services/accounts.js';
import { rankFor, rankById, dateKey } from '../services/progression.js';
import { mascot, Mood } from '../ui/mascot.js';
import { avatar, topbar, openSheet, confirmSheet } from '../ui/components.js';
import { esc, fmt, onAction, relTime, toast } from '../core/dom.js';
import { navigate } from '../core/router.js';

export const friendLink = (code) => `${location.href.split('#')[0]}#/friends/add/${code}`;

function qrSVG(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

export function rankBadge(bp, { small = false } = {}) {
  const { rank } = rankFor(bp ?? 0);
  return `<span class="rank-badge ${small ? 'small' : ''}" style="--rk:${rank.color}">${rank.icon} ${esc(rank.name)}</span>`;
}

function onlineDot(code) {
  return presence.isOnline(code) ? '<i class="online-dot on" title="online"></i>' : '<i class="online-dot" title="offline"></i>';
}

function recordText(r) {
  if (!r || !r.games) return 'Noch nicht gegeneinander gespielt';
  const s = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  return `${s(r.wins, 'Sieg', 'Siege')} – ${s(r.losses, 'Niederlage', 'Niederlagen')}${r.draws ? ` – ${r.draws} Remis` : ''}`;
}

function friendRow(f) {
  const c = f.card ?? {};
  const today = c.daily?.date === dateKey() ? c.daily : null;
  if (f.status === 'incoming') {
    return `
      <div class="friend-row card incoming">
        ${avatar(f, 44)}
        <span class="fr-info"><b>${esc(f.name)}</b><small>möchte mit dir befreundet sein</small></span>
        <button class="btn-primary small-btn" data-action="accept" data-code="${f.code}">Annehmen</button>
        <button class="icon-btn small" data-action="decline" data-code="${f.code}" aria-label="Ablehnen">✕</button>
      </div>`;
  }
  if (f.status === 'outgoing') {
    return `
      <div class="friend-row card pending">
        ${avatar(f, 44)}
        <span class="fr-info"><b>${esc(f.name === 'Unbekannt' ? formatCode(f.code) : f.name)}</b><small>⏳ Anfrage gesendet – wird zugestellt, sobald ${f.name === 'Unbekannt' ? 'die Person' : esc(f.name)} online ist</small></span>
        <button class="icon-btn small" data-action="decline" data-code="${f.code}" aria-label="Zurückziehen">✕</button>
      </div>`;
  }
  return `
    <a class="friend-row card" href="#/friends/${f.code}">
      <span class="fr-av">${avatar(f, 46)}${onlineDot(f.code)}</span>
      <span class="fr-info">
        <b>${esc(f.name)}</b>
        <small>${rankBadge(c.bp, { small: true })} · ${fmt(c.bp ?? 0)} 🧠</small>
        <small class="fr-record">${recordText(f.record)}${today ? ` · 📅 heute ${fmt(today.score)}` : ''}</small>
      </span>
      ${c.loginStreak > 1 ? `<span class="fr-streak">🔥${c.loginStreak}</span>` : ''}
      <span class="chev">›</span>
    </a>`;
}

/** Freund per Code anfragen (gemeinsam für Formular & Link) */
async function sendRequest(code) {
  const c = normalizeFriendCode(code);
  if (!isValidFriendCode(c)) { toast('Ein Freundescode hat 6 Zeichen'); return false; }
  try {
    const res = await presence.requestFriend(c);
    haptics.notify('success');
    toast(res === 'accepted' ? '🤝 Ihr seid jetzt Freunde!' : res === 'friend' ? 'Ihr seid schon befreundet 😊' : '📨 Anfrage gesendet!');
    return true;
  } catch (e) {
    toast(e.message);
    return false;
  }
}

// ═════════════════════════════ Liste ═════════════════════════════
export async function FriendsView(el) {
  const account = accounts.active();
  const render = async () => {
    const friends = await backend.getFriends();
    const incoming = friends.filter((f) => f.status === 'incoming');
    const real = friends.filter((f) => f.status === 'friend');
    const outgoing = friends.filter((f) => f.status === 'outgoing');
    const onlineCount = real.filter((f) => presence.isOnline(f.code)).length;
    el.querySelector('[data-list]').innerHTML = `
      ${incoming.length ? `<h3 class="section-title">Anfragen (${incoming.length})</h3><div class="list">${incoming.map(friendRow).join('')}</div>` : ''}
      <h3 class="section-title">Freunde (${real.length})${real.length ? ` · ${onlineCount} online` : ''}</h3>
      <div class="list">${real.length ? real.map(friendRow).join('') : `
        <div class="card center muted">Noch keine Freunde – teile deinen Code oder scanne den QR-Code eines Freundes! 👆</div>`}</div>
      ${outgoing.length ? `<h3 class="section-title">Gesendet</h3><div class="list">${outgoing.map(friendRow).join('')}</div>` : ''}`;
  };

  el.innerHTML = `
    ${topbar({ title: 'Freunde' })}
    <div class="card my-code">
      <div class="my-code-text">
        <small>Dein Freundescode</small>
        <b class="friend-code">${formatCode(account.code)}</b>
        <div class="my-code-btns">
          <button class="btn-secondary small-btn" data-action="share-code">🔗 Teilen</button>
          <button class="btn-secondary small-btn" data-action="show-qr">▦ QR-Code</button>
        </div>
      </div>
      <div class="my-code-status" data-presence></div>
    </div>
    <div class="card join-card">
      <input class="code-input friend" data-code maxlength="7" placeholder="ABC-123" autocapitalize="characters" autocomplete="off" spellcheck="false">
      <button class="btn-primary" data-action="add">Hinzufügen</button>
    </div>
    <div data-list><div class="spinner"></div></div>
    <p class="footer-note">Freunde siehst du online, solange sie Kuizzler geöffnet haben. Anfragen & Profile werden direkt von Handy zu Handy zugestellt.</p>
  `;

  const presenceText = () => ({
    online: '🟢 Du bist für Freunde erreichbar',
    connecting: '⏳ Verbinde …',
    offline: '🔴 Offline – Freunde-Abgleich pausiert',
    conflict: '⚠️ Dein Konto ist auf einem anderen Gerät/Tab geöffnet',
    off: '',
  }[presence.status] ?? '');
  const updPresence = () => { el.querySelector('[data-presence]').textContent = presenceText(); };
  updPresence();
  await render();
  presence.syncAll();

  const input = el.querySelector('[data-code]');
  input.addEventListener('input', () => {
    const c = normalizeFriendCode(input.value);
    input.value = c.length > 3 ? `${c.slice(0, 3)}-${c.slice(3)}` : c;
  });

  const unsubP = presence.subscribe((type) => { if (type === 'status') updPresence(); else render(); });
  const onFriends = () => render();
  window.addEventListener('kuizzler:friends', onFriends);

  const off = onAction(el, {
    add: async () => { if (await sendRequest(input.value)) { input.value = ''; render(); } },
    accept: async (t) => { haptics.notify('success'); await presence.acceptFriend(t.dataset.code); toast('🤝 Ihr seid jetzt Freunde!'); render(); },
    decline: async (t) => { await presence.removeFriend(t.dataset.code); render(); },
    'share-code': async () => {
      const text = `Lass uns auf Kuizzler befreundet sein! Mein Code: ${formatCode(account.code)}`;
      try {
        if (navigator.share) await navigator.share({ title: 'Kuizzler', text, url: friendLink(account.code) });
        else { await navigator.clipboard.writeText(`${text} ${friendLink(account.code)}`); toast('Link kopiert 📋'); }
      } catch { /* abgebrochen */ }
    },
    'show-qr': () => openSheet(`
      <h2 class="sheet-title">Dein Freundes-QR-Code</h2>
      <p class="muted">Lass deinen Freund diesen Code mit der Handy-Kamera scannen.</p>
      <div class="qr big">${qrSVG(friendLink(account.code))}</div>
      <p class="center"><b class="friend-code">${formatCode(account.code)}</b></p>
      <button class="btn-primary block" data-close>Fertig</button>`),
  });
  return () => { off(); unsubP(); window.removeEventListener('kuizzler:friends', onFriends); };
}

// ═════════════════════════════ Hinzufügen per Link ═════════════════════════════
export async function FriendAddView(el, code) {
  const c = normalizeFriendCode(code);
  const me = accounts.active();
  el.innerHTML = `
    ${topbar({ title: 'Freund hinzufügen', back: '#/friends' })}
    <div class="wait-stage">
      <div class="wait-mascot">${mascot(Mood.HAPPY, { size: 120 })}</div>
      <div class="card center">
        ${c === me.code
          ? '<h2>Das bist du selbst 😄</h2><p class="muted">Schick den Link einem Freund!</p><a class="btn-primary" href="#/friends">Zu den Freunden</a>'
          : `<h2>Freund hinzufügen?</h2><p class="muted">Freundescode <b>${formatCode(c)}</b></p>
             <button class="btn-primary" data-action="add">🤝 Freundschaftsanfrage senden</button>`}
      </div>
    </div>`;
  return onAction(el, {
    add: async (t) => { t.disabled = true; if (await sendRequest(c)) navigate('/friends', true); else t.disabled = false; },
  });
}

// ═════════════════════════════ Detail ═════════════════════════════
export async function FriendDetailView(el, code) {
  const f = await backend.getFriend(code);
  if (!f || f.status !== 'friend') { navigate('/friends', true); return; }
  const me = await backend.getMyCard();
  const c = f.card ?? {};
  const r = f.record;
  const { rank, next, progress } = rankFor(c.bp ?? 0);
  const today = c.daily?.date === dateKey() ? c.daily : null;
  const myToday = me.daily;
  const mood = !r?.games ? Mood.THINKING : r.wins > r.losses ? Mood.CELEBRATE : r.wins < r.losses ? Mood.SAD : Mood.WOW;
  const streakTxt = r?.streak && r.streak.count > 1
    ? { win: `🔥 Du hast ${r.streak.count}× in Folge gewonnen`, loss: `🥶 ${r.streak.count} Niederlagen in Folge`, draw: `🤝 ${r.streak.count}× Remis in Folge` }[r.streak.type]
    : '';

  el.innerHTML = `
    ${topbar({ title: esc(f.name), back: '#/friends' })}
    <div class="card friend-hero">
      <span class="fr-av">${avatar(f, 72)}${onlineDot(code)}</span>
      <div>
        <h2>${esc(f.name)}</h2>
        ${rankBadge(c.bp)}
        <div class="rank-bar"><i style="width:${Math.round(progress * 100)}%;background:${rank.color}"></i></div>
        <small class="muted">${fmt(c.bp ?? 0)} 🧠${next ? ` · noch ${fmt(next.min - (c.bp ?? 0))} bis ${next.icon} ${esc(next.name)}` : ''}</small>
      </div>
    </div>

    <h3 class="section-title">Eure Bilanz</h3>
    <div class="card h2h-hero">
      <div class="h2h-side">${avatar(me, 50)}<b>Du</b></div>
      <div class="h2h-big"><span class="w">${r?.wins ?? 0}</span><span class="sep">:</span><span class="l">${r?.losses ?? 0}</span>${r?.draws ? `<small>${r.draws} Remis</small>` : ''}</div>
      <div class="h2h-side">${avatar(f, 50)}<b>${esc(f.name)}</b></div>
    </div>
    <div class="setup-hero">${mascot(mood, { size: 76 })}<div class="bubble left">${r?.games
      ? `${recordText(r)} gegen ${esc(f.name)}${streakTxt ? `<br>${streakTxt}` : ''}<br><small class="muted">Letztes Spiel ${relTime(r.last.ts)}</small>`
      : `Ihr habt noch nicht gegeneinander gespielt – lad ${esc(f.name)} in einen Online-Raum ein!`}</div></div>

    <h3 class="section-title">Tagesquiz heute</h3>
    <div class="card daily-compare">
      <div><small>Du</small><b>${myToday ? fmt(myToday.score) : '–'}</b><span>${myToday?.row ?? 'noch nicht gespielt'}</span></div>
      <div><small>${esc(f.name)}</small><b>${today ? fmt(today.score) : '–'}</b><span>${today?.row ?? 'noch nicht gespielt'}</span></div>
    </div>

    <div class="stat-grid">
      <div class="stat card"><b>🔥 ${c.loginStreak ?? 0}</b><small>Login-Streak</small></div>
      <div class="stat card"><b>📅 ${c.dailyStreak ?? 0}</b><small>Tagesquiz-Streak</small></div>
      <div class="stat card"><b>${Math.round((c.stats?.winRate ?? 0) * 100)} %</b><small>Siegquote (Duelle)</small></div>
    </div>

    <button class="btn-duel compact online" data-action="invite"><span class="btn-duel-icon">🎮</span><span class="btn-duel-text">In Online-Raum einladen</span></button>
    <button class="btn-secondary block" data-action="remove">Freund entfernen</button>
    <p class="footer-note">Profil zuletzt aktualisiert ${f.lastSeen ? relTime(f.lastSeen) : 'nie'}.</p>
  `;
  presence.send(code, { t: 'card' });

  return onAction(el, {
    invite: async (t) => {
      t.disabled = true;
      haptics.impact('medium');
      await inviteToRoom([f]);
      t.disabled = false;
    },
    remove: async () => {
      const ok = await confirmSheet({ title: `${esc(f.name)} entfernen?`, text: 'Eure Bilanz bleibt gespeichert.', ok: 'Entfernen', danger: true });
      if (!ok) return;
      await presence.removeFriend(code);
      navigate('/friends', true);
    },
  });
}

/** Erstellt bei Bedarf einen Raum und lädt Freunde ein */
async function inviteToRoom(friends) {
  let s = onlineSession.get();
  if (!s?.isHost) {
    const [profile, settings, prog] = await Promise.all([backend.getProfile(), backend.getSettings(), backend.getProgress()]);
    s = await onlineSession.host({ profile: { ...profile, rankId: prog.rank.rank.id }, timeMode: settings.timeMode, categories: settings.categories ?? [] });
    await new Promise((res) => {
      if (s.status === 'online') return res();
      const un = s.subscribe(() => { if (s.status === 'online') { un(); res(); } });
      setTimeout(res, 8000);
    });
  }
  const results = await Promise.all(friends.map((f) => presence.invite(f.code, s.state.code)));
  const ok = results.filter(Boolean).length;
  toast(ok ? `📨 Einladung gesendet!` : '😴 Gerade nicht online – teile den Raum-Code direkt.');
  navigate('/online/room');
}

/** Auswahl-Sheet: Freunde in den aktuellen Raum einladen */
export async function openInviteSheet(roomCode) {
  const friends = (await backend.getFriends()).filter((f) => f.status === 'friend');
  const sorted = [...friends].sort((a, b) => presence.isOnline(b.code) - presence.isOnline(a.code));
  openSheet(`
    <h2 class="sheet-title">📨 Freunde einladen</h2>
    <p class="muted">Raum <b>${esc(roomCode)}</b> – Freunde, die Kuizzler gerade offen haben, bekommen sofort eine Einladung.</p>
    <div class="list invite-list">
      ${sorted.length ? sorted.map((f) => `
        <div class="friend-row">
          <span class="fr-av">${avatar(f, 38)}${onlineDot(f.code)}</span>
          <span class="fr-info"><b>${esc(f.name)}</b><small>${presence.isOnline(f.code) ? 'online' : 'offline'}</small></span>
          <button class="btn-primary small-btn" data-invite="${f.code}">Einladen</button>
        </div>`).join('') : '<p class="muted center">Du hast noch keine Freunde hinzugefügt.</p>'}
    </div>
    <button class="btn-secondary block" data-close>Fertig</button>`,
  (sheet) => {
    sheet.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-invite]');
      if (!b) return;
      b.disabled = true;
      b.textContent = '…';
      const ok = await presence.invite(b.dataset.invite, roomCode);
      b.textContent = ok ? '✓ Gesendet' : '😴 Offline';
      haptics.selection();
    });
  });
}

export { rankById };
