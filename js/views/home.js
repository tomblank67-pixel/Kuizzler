import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { HomeViewModel } from '../viewmodels/homeViewModel.js';
import { mascot, setMood, Mood } from '../ui/mascot.js';
import { avatar, openSheet, bindTimePicker } from '../ui/components.js';
import { esc, fmt, onAction, relTime, toast } from '../core/dom.js';
import { navigate } from '../core/router.js';
import { MatchStatus, TimeMode } from '../models/models.js';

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

function matchesHTML(vm) {
  const active = vm.activeMatches;
  const recent = vm.recentMatches;
  return `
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
      <div class="logo">Kuizz<span>ler</span></div>
      <a class="icon-btn" href="#/settings" aria-label="Einstellungen">⚙️</a>
    </header>

    <div class="hero">
      <div class="bubble pop-in">${greet}</div>
      <button class="mascot-tap" data-action="poke" aria-label="Maskottchen">${mascot(Mood.IDLE, { size: 150 })}</button>
    </div>

    <button class="btn-duel" data-action="duel">
      <span class="btn-duel-icon">⚔️</span>
      <span class="btn-duel-text">DUELL<small>10 Fragen · Wissen & Schätzen</small></span>
    </button>

    <div class="quick-grid">
      <button class="tile" data-action="time"><span class="tile-icon">⏱️</span><span class="tile-label">Zeit</span><b class="tile-value" data-time>${TimeMode.shortLabel(vm.settings.timeMode)}</b></button>
      <a class="tile" href="#/leaderboard"><span class="tile-icon">🏆</span><span class="tile-label">Rangliste</span><b class="tile-value">#${vm.rank}</b></a>
      <a class="tile" href="#/stats"><span class="tile-icon">🤝</span><span class="tile-label">Bilanz</span><b class="tile-value">${s.wins}–${s.losses}</b></a>
    </div>

    ${showInstall ? `
    <div class="card install-hint">
      <span>📲</span>
      <p>${isIOS() ? 'Tipp: Tippe unten auf <b>Teilen</b> und dann <b>„Zum Home-Bildschirm“</b> – dann hast du Kuizzler wie eine App.' : 'Tipp: Füge Kuizzler über das Browser-Menü zum Startbildschirm hinzu.'}</p>
      <button class="icon-btn small" data-action="dismiss-install" aria-label="Schließen">✕</button>
    </div>` : ''}

    <div data-matches>${matchesHTML(vm)}</div>
  `;

  const hero = el.querySelector('.hero');
  const bubble = el.querySelector('.bubble');
  if (vm.readyCount) {
    setMood(hero, Mood.WOW);
    bubble.textContent = vm.readyCount === 1 ? 'Ein Duell wartet auf die Auswertung! 🔥' : `${vm.readyCount} Auswertungen warten! 🔥`;
  }

  let pokeTimer;
  const off = onAction(el, {
    duel: () => { haptics.impact('medium'); navigate('/setup'); },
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

  return () => { off(); unsub(); vm.dispose(); clearTimeout(pokeTimer); };
}
