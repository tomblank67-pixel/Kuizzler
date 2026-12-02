/**
 * Online-Modus: Jeder spielt auf seinem eigenen Handy.
 * #/online            → Menü (Raum erstellen / beitreten)
 * #/online/join/CODE  → Beitreten (z. B. per QR-Code)
 * #/online/room       → Raum: Lobby → Spielen → Warten → gemeinsame Auswertung
 */
import qrcode from '../../vendor/qrcode.mjs';
import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { onlineSession } from '../services/online/session.js';
import { MAX_ONLINE_PLAYERS } from '../services/online/onlineHost.js';
import { normalizeCode, isValidCode, joinUrl } from '../services/online/transport.js';
import { DuelPlayViewModel } from '../viewmodels/duelPlayViewModel.js';
import { MultiRevealModel } from '../viewmodels/multiRevealModel.js';
import { mountMultiReveal } from './multiReveal.js';
import { mountPlay } from './play.js';
import { PLAYER_AVATARS } from '../data/players.js';
import { mascot, Mood } from '../ui/mascot.js';
import { avatar, topbar, bindTimePicker, bindCategoryPicker, categoryLabel, confirmSheet } from '../ui/components.js';
import { esc, onAction, toast } from '../core/dom.js';
import { navigate } from '../core/router.js';
import { TimeMode } from '../models/models.js';
import { rankById } from '../services/progression.js';
import { presence } from '../services/online/presence.js';
import { openInviteSheet } from './friends.js';

const PLAYER_COLORS = ['#6c4cff', '#ff8a3d', '#22c55e', '#ec4899', '#2fb4ff', '#eab308', '#14b8a6', '#f43f5e'];

function profileCard(profile) {
  return `
    <div class="card">
      <label class="field"><span>Dein Name (sehen die anderen)</span>
        <input type="text" maxlength="14" value="${profile.name === 'Du' ? '' : esc(profile.name)}" placeholder="z. B. Anna" data-name autocomplete="nickname">
      </label>
      <div class="avatar-picker">
        ${PLAYER_AVATARS.map((a) => `<button class="av-opt ${a === profile.avatar ? 'active' : ''}" data-action="avatar" data-a="${a}">${a}</button>`).join('')}
      </div>
    </div>`;
}

/** Liest Name & Avatar aus dem Formular und speichert das Profil. Gibt null zurück, wenn der Name fehlt. */
async function saveProfileFromForm(el) {
  const name = el.querySelector('[data-name]').value.trim().slice(0, 14);
  if (!name) {
    toast('Bitte gib zuerst deinen Namen ein ✏️');
    el.querySelector('[data-name]').focus();
    return null;
  }
  const av = el.querySelector('.av-opt.active')?.dataset.a;
  const current = await backend.getProfile();
  const color = current.color && current.color !== '#6c4cff' ? current.color : PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)];
  const p = await backend.updateProfile({ name, avatar: av ?? current.avatar, color });
  const prog = await backend.getProgress();
  return { ...p, rankId: prog.rank.rank.id };
}

const avatarAction = (el) => (t) => {
  el.querySelectorAll('.av-opt').forEach((b) => b.classList.toggle('active', b === t));
  haptics.selection();
};

// ═════════════════════════════ Menü ═════════════════════════════
export async function OnlineMenuView(el) {
  const [profile, settings] = await Promise.all([backend.getProfile(), backend.getSettings()]);
  const saved = onlineSession.savedRoom();
  let timeMode = settings.timeMode;
  let categories = settings.categories ?? [];

  el.innerHTML = `
    ${topbar({ title: 'Online mit Freunden' })}
    <div class="setup-hero">
      ${mascot(Mood.HAPPY, { size: 90 })}
      <div class="bubble left">Jeder spielt an seinem <b>eigenen Handy</b>! Einer erstellt einen Raum, die anderen treten mit dem Code oder QR-Code bei. 📱📱📱</div>
    </div>

    ${saved ? `
      <div class="card resume-room">
        <span>🌐</span>
        <p>Du bist noch in Raum <b>${esc(saved.code)}</b>${saved.isHost ? ' (als Host)' : ''}.</p>
        <a class="btn-primary" href="#/online/room">Zurück</a>
      </div>` : ''}

    <h3 class="section-title">Du</h3>
    ${profileCard(profile)}

    <h3 class="section-title">Raum beitreten</h3>
    <div class="card join-card">
      <input class="code-input" data-code maxlength="4" placeholder="CODE" autocapitalize="characters" autocomplete="off" spellcheck="false" inputmode="text">
      <button class="btn-primary" data-action="join">Beitreten</button>
    </div>

    <h3 class="section-title">Oder: neuen Raum erstellen</h3>
    <div class="card"><p class="card-label">Kategorien</p><div data-cats></div></div>
    <div class="card"><p class="card-label">Zeit pro Frage</p><div data-picker></div></div>
    <button class="btn-duel compact online" data-action="host"><span class="btn-duel-icon">🌐</span><span class="btn-duel-text">Raum erstellen</span></button>
    <p class="footer-note">Alle Handys brauchen Internet (WLAN oder mobile Daten). Die Spieldaten gehen direkt von Handy zu Handy.</p>
  `;

  bindTimePicker(el.querySelector('[data-picker]'), timeMode, (tm) => { timeMode = tm; });
  bindCategoryPicker(el.querySelector('[data-cats]'), categories, (c) => { categories = c; });
  const codeInput = el.querySelector('[data-code]');
  codeInput.addEventListener('input', () => { codeInput.value = normalizeCode(codeInput.value); });
  codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.querySelector('[data-action="join"]').click(); });

  return onAction(el, {
    avatar: avatarAction(el),
    join: async (t) => {
      const code = normalizeCode(codeInput.value);
      if (!isValidCode(code)) { toast('Der Code hat 4 Zeichen'); codeInput.focus(); return; }
      const p = await saveProfileFromForm(el);
      if (!p) return;
      t.disabled = true;
      haptics.impact('medium');
      onlineSession.end();
      await onlineSession.join(code, p);
      navigate('/online/room');
    },
    host: async (t) => {
      const p = await saveProfileFromForm(el);
      if (!p) return;
      t.disabled = true;
      haptics.impact('heavy');
      await backend.updateSettings({ timeMode, categories });
      onlineSession.end();
      try {
        await onlineSession.host({ profile: p, timeMode, categories });
        navigate('/online/room');
      } catch (e) {
        console.error(e);
        toast('Raum konnte nicht erstellt werden – Internet?');
        t.disabled = false;
      }
    },
  });
}

// ═════════════════════════════ Beitreten per Link ═════════════════════════════
export async function OnlineJoinView(el, rawCode) {
  const code = normalizeCode(rawCode);
  const active = onlineSession.get();
  if (active && !active.isHost && active.code === code) { navigate('/online/room', true); return; }
  const profile = await backend.getProfile();

  el.innerHTML = `
    ${topbar({ title: 'Raum beitreten' })}
    <div class="setup-hero">
      ${mascot(Mood.WOW, { size: 90 })}
      <div class="bubble left">Du wurdest in Raum <b>${esc(code)}</b> eingeladen! Wie heißt du?</div>
    </div>
    ${profileCard(profile)}
    <button class="btn-duel compact online" data-action="join"><span class="btn-duel-icon">🚪</span><span class="btn-duel-text">Raum ${esc(code)} beitreten</span></button>
  `;
  return onAction(el, {
    avatar: avatarAction(el),
    join: async (t) => {
      if (!isValidCode(code)) { toast('Ungültiger Code'); return; }
      const p = await saveProfileFromForm(el);
      if (!p) return;
      t.disabled = true;
      haptics.impact('medium');
      onlineSession.end();
      await onlineSession.join(code, p);
      navigate('/online/room', true);
    },
  });
}

// ═════════════════════════════ Raum ═════════════════════════════
function qrSVG(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

/** Freundes-Status pro Freundescode (für „＋ Freund“-Knöpfe) */
let friendStatus = new Map();
async function refreshFriendStatus() {
  friendStatus = new Map((await backend.getFriends()).map((f) => [f.code, f.status]));
}

function friendButton(p, meId) {
  if (!p.code || p.id === meId) return '';
  const st = friendStatus.get(p.code);
  if (st === 'friend') return '<em class="badge friend">🤝 Freund</em>';
  if (st === 'outgoing') return '<em class="badge">⏳ angefragt</em>';
  return `<button class="chip small add-friend" data-action="add-friend" data-code="${esc(p.code)}" data-name="${esc(p.name)}" data-avatar="${esc(p.avatar)}" data-color="${esc(p.color)}">＋ Freund</button>`;
}

function playerRow(p, state, meId, { showProgress = false, canDrop = false } = {}) {
  const pct = Math.round(((p.answered ?? 0) / 10) * 100);
  const rank = p.rankId ? rankById(p.rankId) : null;
  return `
    <div class="room-player ${p.connected ? '' : 'offline'} ${p.id === meId ? 'me' : ''}">
      ${avatar(p, 40)}
      <span class="rp-info">
        <b>${rank ? `<span class="rank-mini" title="${esc(rank.name)}">${rank.icon}</span> ` : ''}${esc(p.name)}${p.id === meId ? ' <em class="badge">Du</em>' : ''}${p.isHost ? ' <em class="badge host">👑 Host</em>' : ''}</b>
        ${showProgress && p.participating ? `
          <span class="rp-progress"><i style="width:${pct}%"></i></span>
          <small>${p.finished ? '✅ Fertig – Antworten versiegelt' : `${p.answered ?? 0}/10 beantwortet`}${p.connected ? '' : ' · 📵 getrennt'}</small>`
          : `<small>${p.connected ? '🟢 verbunden' : '📵 getrennt – verbindet neu…'}${showProgress && !p.participating ? ' · schaut zu' : ''}</small>`}
      </span>
      ${canDrop && !p.finished && !p.connected && p.participating && p.id !== meId ? `<button class="btn-danger small-btn" data-action="drop" data-id="${esc(p.id)}">Ohne weiter</button>` : friendButton(p, meId)}
    </div>`;
}

export async function OnlineRoomView(el) {
  const profile = await backend.getProfile();
  const s = onlineSession.get() ?? await onlineSession.restore(profile);
  if (!s) { navigate('/online', true); return; }

  el.innerHTML = `<div class="conn-pill hidden" data-pill></div><div class="room-body" data-body></div>`;
  const pill = el.querySelector('[data-pill]');
  const body = el.querySelector('[data-body]');
  let mode = null;
  let playCleanup = null;
  let reveal = null;
  let lastRevealGame = null;
  let finishedLocally = new Set();

  const teardown = () => {
    playCleanup?.(); playCleanup = null;
    reveal?.destroy(); reveal = null;
  };

  const leave = async () => {
    const ok = await confirmSheet({
      title: s.isHost ? 'Raum schließen?' : 'Raum verlassen?',
      text: s.isHost ? 'Alle Mitspieler werden getrennt.' : 'Du kannst später mit dem Code wieder beitreten (solange keine Runde läuft).',
      ok: s.isHost ? 'Schließen' : 'Verlassen', danger: true,
    });
    if (!ok) return;
    teardown();
    onlineSession.end();
    navigate('/');
  };

  // ───────── Verbindungsstatus ─────────
  const updatePill = () => {
    let txt = '';
    if (s.isHost) {
      if (s.status === 'connecting') txt = '⏳ Raum wird geöffnet…';
      else if (s.status === 'offline') txt = '🔴 Keine Verbindung – versuche erneut…';
    } else if (s.state) {
      if (s.status === 'reconnecting' || s.status === 'connecting') txt = '🔴 Verbindung weg – verbinde neu…';
    }
    pill.textContent = txt;
    pill.classList.toggle('hidden', !txt);
  };

  // ───────── Sonderzustände (Mitspieler) ─────────
  const renderMessage = (icon, title, text, button = '<a class="btn-primary" href="#/">Zum Start</a>') => {
    teardown(); mode = 'message';
    body.innerHTML = `
      ${topbar({ title: 'Online-Raum' })}
      <div class="wait-stage">
        <div class="wait-mascot">${mascot(icon, { size: 130 })}</div>
        <div class="card center pop-in"><h2>${title}</h2><p class="muted">${text}</p>${button}</div>
      </div>`;
  };

  const renderConnecting = () => {
    if (mode === 'connecting' && body.querySelector('[data-conn-text]')) {
      body.querySelector('[data-conn-text]').textContent = connText();
      return;
    }
    teardown(); mode = 'connecting';
    body.innerHTML = `
      ${topbar({ title: 'Online-Raum', right: '<button class="icon-btn" data-action="leave" aria-label="Abbrechen">✕</button>' })}
      <div class="wait-stage">
        <div class="wait-mascot">${mascot(Mood.THINKING, { size: 130 })}</div>
        <div class="card center"><div class="spinner"></div><p data-conn-text>${connText()}</p></div>
      </div>`;
  };
  const connText = () => {
    if (s.status === 'notfound') return `Raum ${s.code} nicht gefunden. Hat der Host Kuizzler geöffnet? Wir versuchen es weiter …`;
    return `Verbinde mit Raum ${s.code} …`;
  };

  // ───────── Lobby ─────────
  const renderLobby = (st) => {
    const me = s.myId;
    if (mode !== 'lobby') {
      teardown(); mode = 'lobby';
      body.innerHTML = `
        ${topbar({ title: 'Online-Raum', right: `<button class="icon-btn" data-action="leave" aria-label="${s.isHost ? 'Raum schließen' : 'Raum verlassen'}">✕</button>` })}
        <div class="room-code card">
          <small>Raum-Code</small>
          <div class="code-letters" data-code></div>
          <div class="qr" data-qr></div>
          <p class="muted small">Mit der Handy-Kamera scannen – oder in Kuizzler unter <b>„Online“</b> den Code eingeben.</p>
          <div class="room-invite-btns">
            <button class="btn-secondary" data-action="share">🔗 Link teilen</button>
            <button class="btn-secondary" data-action="invite-friends">📨 Freunde einladen</button>
          </div>
        </div>
        <h3 class="section-title" data-count></h3>
        <div class="list" data-players></div>
        ${s.isHost ? `
          <h3 class="section-title">Kategorien</h3><div class="card" data-cats></div>
          <h3 class="section-title">Zeit pro Frage</h3><div class="card" data-time></div>
          <div class="sticky-cta"><button class="btn-duel compact online" data-action="start-game"><span class="btn-duel-icon">🚀</span><span class="btn-duel-text">Spiel starten</span></button></div>
        ` : `
          <div class="card center lobby-wait">
            ${mascot(Mood.THINKING, { size: 70 })}
            <p><b data-host-name></b> startet gleich das Spiel …</p>
            <p class="muted small" data-summary></p>
          </div>`}`;
      if (s.isHost) {
        bindCategoryPicker(body.querySelector('[data-cats]'), st.settings.categories, (c) => { s.updateSettings({ categories: c }); backend.updateSettings({ categories: c }); });
        bindTimePicker(body.querySelector('[data-time]'), st.settings.timeMode, (tm) => { s.updateSettings({ timeMode: tm }); backend.updateSettings({ timeMode: tm }); });
      }
    }
    const codeEl = body.querySelector('[data-code]');
    if (codeEl.dataset.v !== st.code) {
      codeEl.dataset.v = st.code;
      codeEl.innerHTML = [...st.code].map((c) => `<span>${c}</span>`).join('');
      body.querySelector('[data-qr]').innerHTML = qrSVG(joinUrl(st.code));
    }
    body.querySelector('[data-count]').textContent = `Spieler (${st.players.length}/${MAX_ONLINE_PLAYERS})`;
    body.querySelector('[data-players]').innerHTML = st.players.map((p) => playerRow(p, st, me)).join('')
      + (st.players.length < 2 ? '<div class="card center muted small">Warte auf Mitspieler … Zeig ihnen den QR-Code! 👆</div>' : '');
    if (s.isHost) {
      const btn = body.querySelector('[data-action="start-game"]');
      btn.disabled = st.players.length < 2 || s.status !== 'online';
      btn.querySelector('.btn-duel-text').textContent = st.players.length < 2 ? 'Warte auf Mitspieler…' : `Spiel starten (${st.players.length} Spieler)`;
    } else {
      body.querySelector('[data-host-name]').textContent = st.hostName;
      body.querySelector('[data-summary]').textContent = `${categoryLabel(st.settings.categories)} · ⏱️ ${TimeMode.label(st.settings.timeMode)}`;
    }
  };

  // ───────── Spielen ─────────
  const progressList = (st, opts = {}) => st.players.map((p) => playerRow(p, st, s.myId, { showProgress: true, ...opts })).join('');

  const renderReady = (st) => {
    const key = `kuizzler.online.progress.${st.game.id}`;
    const done = JSON.parse(localStorage.getItem(key) || '[]').length;
    if (mode !== 'ready') {
      teardown(); mode = 'ready';
      body.innerHTML = `
        ${topbar({ title: 'Online-Raum', right: '<button class="icon-btn" data-action="leave" aria-label="Verlassen">✕</button>' })}
        <div class="handoff">
          <div class="handoff-card card pop-in">
            ${mascot(Mood.HAPPY, { size: 90 })}
            <h2>${done ? 'Weiter geht\'s!' : 'Die Runde läuft! 🚀'}</h2>
            <p class="muted">Alle spielen gleichzeitig dieselben 10 Fragen – jeder auf seinem Handy. Punkte bleiben geheim bis zur gemeinsamen Auswertung.</p>
            <p class="muted small">${categoryLabel(st.settings.categories)} · ⏱️ ${TimeMode.label(st.settings.timeMode)}</p>
            <button class="btn-duel compact online" data-action="go"><span class="btn-duel-icon">▶️</span><span class="btn-duel-text">${done ? `Weiterspielen (${done}/10)` : "Los geht's!"}</span></button>
          </div>
          <h3 class="section-title">Mitspieler</h3>
          <div class="list" data-progress></div>
        </div>`;
    }
    body.querySelector('[data-progress]').innerHTML = progressList(st);
  };

  const startPlay = async () => {
    const st = s.state;
    const g = st.game;
    const me = st.players.find((p) => p.id === s.myId);
    const key = `kuizzler.online.progress.${g.id}`;
    const adapter = {
      getMatch: async () => ({
        questions: g.questions,
        timeMode: st.settings.timeMode,
        myFinished: false,
        myProgress: JSON.parse(localStorage.getItem(key) || '[]'),
        players: { me, opponent: me },
      }),
      saveProgress: (_, answers) => { localStorage.setItem(key, JSON.stringify(answers)); s.reportProgress(answers.length); },
      submitAnswers: async (_, answers) => { finishedLocally.add(g.id); s.submit(answers); localStorage.removeItem(key); },
    };
    const vm = new DuelPlayViewModel(adapter, g.id);
    await vm.load();
    teardown(); mode = 'play';
    const others = st.players.filter((p) => p.id !== s.myId && p.participating);
    playCleanup = mountPlay(body, vm, {
      vsHTML: `${avatar(me, 28)}<span>vs</span>${others.slice(0, 4).map((o) => avatar(o, 24)).join('')}${others.length > 4 ? `<span>+${others.length - 4}</span>` : ''}`,
      exitText: 'Deine Antworten bleiben gespeichert – du kannst gleich weiterspielen.',
      onExit: () => { mode = null; update(); },
      onFinished: () => { mode = null; update(); },
    });
  };

  const renderWaiting = (st) => {
    if (mode !== 'waiting') {
      teardown(); mode = 'waiting';
      body.innerHTML = `
        ${topbar({ title: 'Online-Raum', right: '<button class="icon-btn" data-action="leave" aria-label="Verlassen">✕</button>' })}
        <div class="wait-stage">
          <div class="wait-mascot">${mascot(Mood.THINKING, { size: 110 })}</div>
          <div class="card center"><h2>Antworten versiegelt 🔐</h2><p class="muted">Sobald alle fertig sind, startet die gemeinsame Auswertung – auf allen Handys gleichzeitig.</p></div>
          <div class="list" data-progress style="width:100%"></div>
        </div>`;
    }
    body.querySelector('[data-progress]').innerHTML = progressList(st, { canDrop: s.isHost });
  };

  const renderSpectator = (st) => {
    if (mode !== 'spectator') {
      teardown(); mode = 'spectator';
      body.innerHTML = `
        ${topbar({ title: 'Online-Raum', right: '<button class="icon-btn" data-action="leave" aria-label="Verlassen">✕</button>' })}
        <div class="card center"><h2>Runde läuft 👀</h2><p class="muted">Du bist ab der nächsten Runde dabei.</p></div>
        <div class="list" data-progress></div>`;
    }
    body.querySelector('[data-progress]').innerHTML = progressList(st);
  };

  // ───────── Auswertung ─────────
  const renderReveal = (st) => {
    if (mode !== 'reveal' || lastRevealGame !== st.game.id) {
      teardown(); mode = 'reveal'; lastRevealGame = st.game.id;
      const players = st.game.participants.map((id) => st.players.find((p) => p.id === id)).filter(Boolean);
      const model = new MultiRevealModel({ players, questions: st.game.questions, answers: st.game.results });
      reveal = mountMultiReveal(body, model, {
        title: 'Gemeinsame Auswertung',
        mode: s.isHost ? 'host' : 'remote',
        controllerName: st.hostName,
        highlightId: s.myId,
        intro: s.isHost
          ? 'Alle sind fertig! Du steuerst die Auswertung – alle Handys zeigen dasselbe. Los geht\'s!'
          : `Alle sind fertig! ${esc(st.hostName)} schaltet die Fragen weiter – alle Handys zeigen dasselbe.`,
        topRight: s.isHost ? null : '<span class="icon-btn ghost"></span>',
        onStep: (step) => s.revealTo(step),
        finalActionsHTML: () => s.isHost
          ? `<button class="btn-duel compact online" data-action="new-round"><span class="btn-duel-icon">🔁</span><span class="btn-duel-text">Neue Runde</span></button>
             <button class="btn-secondary block" data-action="leave">Raum schließen</button>`
          : `<div class="remote-control-note">⏳ Warte, ob <b>${esc(st.hostName)}</b> eine neue Runde startet …</div>
             <button class="btn-secondary block" data-action="leave">Raum verlassen</button>`,
        actions: {
          'new-round': () => { haptics.impact('medium'); s.newRound(); },
        },
      });
    }
    reveal.goTo(st.revealStep);
    if (st.revealStep >= st.game.questions.length) {
      // Erst am Ende werten – sonst würden Toasts das Ergebnis verraten
      const players = st.game.participants.map((id) => st.players.find((p) => p.id === id)).filter(Boolean);
      backend.recordOnlineResult({ gameId: st.game.id, players, questions: st.game.questions, results: st.game.results, myId: s.myId });
    }
  };

  // ───────── Zentrale Update-Funktion ─────────
  const update = () => {
    updatePill();
    if (!s.isHost) {
      if (s.status === 'rejected') {
        const why = { started: 'In diesem Raum läuft gerade schon eine Runde. Versuch es nach der Runde nochmal.', full: `Der Raum ist voll (maximal ${MAX_ONLINE_PLAYERS} Spieler).` }[s.reason] ?? 'Beitritt nicht möglich.';
        return renderMessage(Mood.SAD, 'Beitritt nicht möglich', why, '<a class="btn-primary" href="#/online">Zurück</a>');
      }
      if (s.status === 'closed') return renderMessage(Mood.SAD, 'Raum geschlossen', 'Der Host hat den Raum geschlossen. Danke fürs Mitspielen! 👋');
    }
    const st = s.state;
    if (!st) return renderConnecting();
    if (st.phase === 'lobby') { finishedLocally = new Set(); return renderLobby(st); }
    if (st.phase === 'playing') {
      const me = st.players.find((p) => p.id === s.myId);
      if (!me?.participating) return renderSpectator(st);
      if (me.finished || finishedLocally.has(st.game.id)) return renderWaiting(st);
      if (mode === 'play') return;
      return renderReady(st);
    }
    if (st.phase === 'reveal') return renderReveal(st);
  };

  const unsub = s.subscribe((type) => {
    if (type === 'closed' && s.isHost) return;
    if (type === 'state' && mode === 'lobby' && s.state?.phase === 'playing') haptics.notify('success');
    update();
  });

  await refreshFriendStatus();
  const onFriends = async () => { await refreshFriendStatus(); if (mode !== 'play' && mode !== 'reveal') update(); };
  window.addEventListener('kuizzler:friends', onFriends);

  const off = onAction(el, {
    leave,
    'add-friend': async (t) => {
      const d = t.dataset;
      t.disabled = true;
      haptics.selection();
      const res = await presence.requestFriend(d.code, { code: d.code, name: d.name, avatar: d.avatar, color: d.color });
      toast(res === 'accepted' ? `🤝 Ihr seid jetzt Freunde!` : `📨 Anfrage an ${d.name} gesendet`);
      await refreshFriendStatus();
      update();
    },
    'invite-friends': () => openInviteSheet(s.state.code),
    share: async () => {
      const url = joinUrl(s.state.code);
      const text = `Komm in meinen Kuizzler-Raum! Code: ${s.state.code}`;
      try {
        if (navigator.share) await navigator.share({ title: 'Kuizzler', text, url });
        else { await navigator.clipboard.writeText(`${text} ${url}`); toast('Link kopiert 📋'); }
      } catch { /* abgebrochen */ }
    },
    'start-game': (t) => {
      t.disabled = true;
      haptics.impact('heavy');
      if (!s.startGame()) { toast('Mindestens 2 Spieler nötig'); t.disabled = false; }
    },
    go: () => { haptics.impact('heavy'); startPlay(); },
    drop: async (t) => {
      const p = s.state.players.find((x) => x.id === t.dataset.id);
      const ok = await confirmSheet({ title: `Ohne ${esc(p?.name ?? '')} weiter?`, text: 'Der Spieler wird aus dieser Runde genommen, damit die Auswertung starten kann.', ok: 'Ohne weiter', danger: true });
      if (ok) s.dropPlayer(t.dataset.id);
    },
  });

  update();
  return () => { unsub(); off(); teardown(); window.removeEventListener('kuizzler:friends', onFriends); };
}
