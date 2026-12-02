import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { HomeViewModel } from '../viewmodels/homeViewModel.js';
import { mascot, setMood, Mood } from '../ui/mascot.js';
import { avatar, openSheet, bindTimePicker } from '../ui/components.js';
import { esc, fmt, onAction, relTime, toast } from '../core/dom.js';
import { navigate } from '../core/router.js';
import { MatchStatus, TimeMode } from '../models/models.js';
import { onlineSession } from '../services/online/session.js';
import { presence } from '../services/online/presence.js';

const GREETINGS = [
  'Bereit für ein Duell, {n}?',
  'Insert Coin… äh, tipp auf DUELL! 🪙',
  'Ich hab neue Fragen geladen, {n}!',
  'Heute wird geschätzt, bis die Balken glühen!',
  'Wer wird heute Schätz-Meister?',
];

function matchRow(m) {
  const opp = m.players.opponent;
  const progress = m.myProgress?.length ?? 0;
  let label, cls = '', href;
  switch (m.status) {
    case MatchStatus.IN_PROGRESS:
      label = progress ? `Weiterspielen · ${progress}/10` : 'Noch nicht gespielt';
      href = `/play/${m.id}`; break;
    case MatchStatus.WAITING_FOR_OPPONENT:
      label = `${esc(opp.name)} spielt noch… 🤫`; cls = 'waiting'; href = `/wait/${m.id}`; break;
    case MatchStatus.READY_TO_REVEAL:
      label = 'Auswertung bereit! 🔥'; cls = 'ready'; href = `/reveal/${m.id}`; break;
    default: {
      const t = m.totals;
      const word = t.me > t.opp ? 'Gewonnen' : t.me < t.opp ? 'Verloren' : 'Unentschieden';
      cls = t.me > t.opp ? 'won' : t.me < t.opp ? 'lost' : '';
      label = `${word} · ${fmt(t.me)} : ${fmt(t.opp)}`;
      href = `/reveal/${m.id}`;
    }
  }
  return `
    <button class="match-row ${cls}" data-action="open" data-href="${href}">
      ${avatar(opp, 40)}
      <span class="match-info"><b>vs. ${esc(opp.name)}</b><small>${label}</small></span>
      <span class="match-meta">${relTime(m.createdAt)}<span class="chev">›</span></span>
    </button>`;
}

function partyRow(p) {
  const done = p.players.filter((pl) => p.finishedAt[pl.id]).length;
  let label, cls = '', href = `/party/${p.id}`;
  if (p.status === 'in_progress') label = `${esc(p.nextPlayer?.name ?? '')} ist dran · ${done}/${p.players.length} fertig`;
  else if (p.status === 'ready_to_reveal') { label = 'Auswertung bereit! 🔥'; cls = 'ready'; href = `/party/${p.id}/reveal`; }
  else {
    const totals = p.players.map((pl) => ({ pl, pts: (p.answers[pl.id] ?? []).reduce((s, a) => s + a.points, 0) }));
    const best = totals.sort((a, b) => b.pts - a.pts)[0];
    label = `🏆 ${esc(best.pl.name)} gewann mit ${fmt(best.pts)} Punkten`;
    href = `/party/${p.id}/reveal`;
  }
  return `
    <button class="match-row party-row ${cls}" data-action="open" data-href="${href}">
      <span class="party-avatars">${p.players.slice(0, 3).map((pl) => avatar(pl, 30)).join('')}</span>
      <span class="match-info"><b>Party · ${p.players.length} Spieler</b><small>${label}</small></span>
      <span class="match-meta">${relTime(p.createdAt)}<span class="chev">›</span></span>
    </button>`;
}

function matchesHTML(vm) {
  const parties = vm.visibleParties;
  const active = vm.activeMatches;
  const recent = vm.recentMatches;
  return `
    ${parties.length ? `<h3 class="section-title">Party-Modus</h3><div class="list">${parties.map(partyRow).join('')}</div>` : ''}
    ${active.length ? `<h3 class="section-title">Laufende Duelle</h3><div class="list">${active.map(matchRow).join('')}</div>` : ''}
    ${recent.length ? `<h3 class="section-title">Zuletzt gespielt</h3><div class="list">${recent.map(matchRow).join('')}</div>` : ''}`;
}

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export async function HomeView(el) {
  const vm = new HomeViewModel(backend);
  await vm.load();
  const greet = GREETINGS[Math.floor(Math.random() * GREETINGS.length)].replace('{n}', esc(vm.profile.name));
  const s = vm.stats;
  const showInstall = !isStandalone() && !vm.settings.installHintDismissed;

  el.innerHTML = `
    <header class="topbar home-top">
      <a class="profile-chip" href="#/profile" data-chip></a>
      <a class="streak-chip" href="#/profile" data-streak></a>
      <a class="icon-btn" href="#/settings" aria-label="Einstellungen">⚙️</a>
    </header>

    <div class="hero">
      <div class="logo">Kuizz<span>ler</span></div>
      <div class="bubble pop-in">${greet}</div>
      <button class="mascot-tap" data-action="poke" aria-label="Maskottchen">${mascot(Mood.IDLE, { size: 130 })}</button>
    </div>

    <div data-daily></div>

    <button class="btn-duel" data-action="duel">
      <span class="btn-duel-icon">⚔️</span>
      <span class="btn-duel-text">DUELL<small>10 Fragen · Wissen & Schätzen</small></span>
    </button>

    <button class="btn-party online" data-action="online">
      <span class="btn-duel-icon">🌐</span>
      <span class="btn-party-text">Online mit Freunden<small>Jeder am eigenen Handy · Code oder QR</small></span>
      <span class="chev">›</span>
    </button>

    <button class="btn-party" data-action="party">
      <span class="btn-duel-icon">🎉</span>
      <span class="btn-party-text">Party-Modus<small>2–6 Spieler · ein Handy · weiterreichen</small></span>
      <span class="chev">›</span>
    </button>

    <div class="quick-grid">
      <button class="tile" data-action="time"><span class="tile-icon">⏱️</span><span class="tile-label">Zeit</span><b class="tile-value" data-time>${TimeMode.shortLabel(vm.settings.timeMode)}</b></button>
      <a class="tile" href="#/leaderboard"><span class="tile-icon">🏆</span><span class="tile-label">Rangliste</span><b class="tile-value">#${vm.rank}</b></a>
      <a class="tile" href="#/stats"><span class="tile-icon">📊</span><span class="tile-label">Bilanz</span><b class="tile-value">${s.wins}–${s.losses}</b></a>
      <a class="tile" href="#/friends" data-friends-tile></a>
    </div>

    ${showInstall ? `
    <div class="card install-hint">
      <span>📲</span>
      <p>${isIOS() ? 'Tipp: Tippe unten auf <b>Teilen</b> und dann <b>„Zum Home-Bildschirm“</b> – dann hast du Kuizzler wie eine App.' : 'Tipp: Füge Kuizzler über das Browser-Menü zum Startbildschirm hinzu.'}</p>
      <button class="icon-btn small" data-action="dismiss-install" aria-label="Schließen">✕</button>
    </div>` : ''}

    ${(() => { const r = onlineSession.savedRoom(); return r ? `
    <a class="match-row ready online-row" href="#/online/room">
      <span class="avatar" style="--av:#2fb4ff;--s:40px">🌐</span>
      <span class="match-info"><b>Online-Raum ${esc(r.code)}</b><small>${r.isHost ? 'Du bist Host' : 'Du bist Mitspieler'} · Zurück in den Raum</small></span>
      <span class="match-meta"><span class="chev">›</span></span>
    </a>` : ''; })()}
    <div data-matches>${matchesHTML(vm)}</div>
  `;

  const renderProgress = () => {
    const p = vm.progress;
    const { rank } = p.rank;
    el.querySelector('[data-chip]').innerHTML = `
      ${avatar(vm.profile, 34)}
      <span class="pc-text"><b>${esc(vm.profile.name)}</b><small style="--rk:${rank.color}">${rank.icon} ${esc(rank.name)}</small></span>
      <span class="pc-bp">${fmt(p.bp)} 🧠</span>`;
    el.querySelector('[data-streak]').innerHTML = `🔥 <b>${p.loginStreak}</b>`;
    const d = p.todayDaily;
    const m = p.missions;
    const done = m.items.filter((i) => i.done).length;
    el.querySelector('[data-daily]').innerHTML = `
      <a class="card daily-card ${d ? 'played' : ''}" href="#/daily">
        <span class="dc-icon">📅</span>
        <span class="dc-text"><b>Tagesquiz</b><small>${d ? `Erledigt · ${fmt(d.score)} Punkte ${d.row}` : `10 neue Fragen – für alle gleich · 🔥 Serie ${p.dailyStreak}`}</small></span>
        <span class="dc-cta">${d ? '✅' : 'Spielen'}</span>
      </a>
      <div class="card missions">
        <div class="ms-head"><b>🎯 Tagesmissionen</b><small>${done}/3 geschafft · je +50 🧠${m.bonus ? ' · 🌟 Bonus geholt!' : ''}</small></div>
        ${m.items.map((it) => `
          <div class="ms-row ${it.done ? 'done' : ''}">
            <span class="ms-icon">${it.done ? '✅' : it.icon}</span>
            <span class="ms-text">${esc(it.text)}<i class="ms-bar"><i style="width:${Math.round((it.progress / it.target) * 100)}%"></i></i></span>
            <b>${it.done ? '+50' : `${it.progress}/${it.target}`}</b>
          </div>`).join('')}
      </div>`;
    const friends = vm.friends.filter((f) => f.status === 'friend');
    const requests = vm.friends.filter((f) => f.status === 'incoming').length;
    const online = friends.filter((f) => presence.isOnline(f.code)).length;
    el.querySelector('[data-friends-tile]').innerHTML = `
      <span class="tile-icon">🤝</span><span class="tile-label">Freunde</span>
      <b class="tile-value">${online ? `${online} 🟢` : friends.length}</b>${requests ? `<i class="tile-badge">${requests}</i>` : ''}`;
  };
  renderProgress();
  const refreshProgress = async () => { await vm.loadProgress(); renderProgress(); };
  window.addEventListener('kuizzler:reward', refreshProgress);
  window.addEventListener('kuizzler:friends', refreshProgress);
  window.addEventListener('kuizzler:progress', refreshProgress);
  const unsubPresence = presence.subscribe((t) => { if (t === 'online' || t === 'synced') renderProgress(); });

  const hero = el.querySelector('.hero');
  const bubble = el.querySelector('.bubble');
  if (vm.readyCount) {
    setMood(hero, Mood.WOW);
    bubble.textContent = vm.readyCount === 1 ? 'Ein Duell wartet auf die Auswertung! 🔥' : `${vm.readyCount} Auswertungen warten! 🔥`;
  }

  let pokeTimer;
  const off = onAction(el, {
    duel: () => { haptics.impact('medium'); navigate('/setup'); },
    online: () => { haptics.impact('medium'); navigate('/online'); },
    party: () => { haptics.impact('medium'); navigate('/party'); },
    open: (t) => { haptics.selection(); navigate(t.dataset.href); },
    poke: () => {
      haptics.impact('light');
      setMood(hero, Mood.HAPPY);
      const lines = ['Hihi, das kitzelt! 😄', 'Noch eine Runde? 🕹️', 'Highscore incoming!', 'Beep boop – ich bin bereit!'];
      bubble.textContent = lines[Math.floor(Math.random() * lines.length)];
      clearTimeout(pokeTimer);
      pokeTimer = setTimeout(() => setMood(hero, Mood.IDLE), 1600);
    },
    time: () => {
      openSheet(`
        <h2 class="sheet-title">⏱️ Zeit-Modus</h2>
        <p class="muted">Wie viel Zeit willst du pro Frage haben?</p>
        <div data-picker></div>
        <button class="btn-primary block" data-close>Fertig</button>`,
      (sheet) => {
        bindTimePicker(sheet.querySelector('[data-picker]'), vm.settings.timeMode, (tm) => vm.setTimeMode(tm));
      });
    },
    'dismiss-install': () => { vm.dismissInstallHint(); el.querySelector('.install-hint')?.remove(); },
  });

  const unsub = vm.subscribe((type, payload) => {
    if (type === 'settings') el.querySelector('[data-time]').textContent = TimeMode.shortLabel(vm.settings.timeMode);
    if (type === 'matches') {
      el.querySelector('[data-matches]').innerHTML = matchesHTML(vm);
      if (payload?.becameReady) {
        haptics.notify('success');
        setMood(hero, Mood.WOW);
        bubble.textContent = 'Dein Gegner ist fertig – Auswertung bereit! 🔥';
        toast('🔥 Auswertung bereit!');
      }
    }
  });
  vm.startPolling();

  return () => {
    off(); unsub(); vm.dispose(); clearTimeout(pokeTimer); unsubPresence();
    window.removeEventListener('kuizzler:reward', refreshProgress);
    window.removeEventListener('kuizzler:friends', refreshProgress);
    window.removeEventListener('kuizzler:progress', refreshProgress);
  };
}
