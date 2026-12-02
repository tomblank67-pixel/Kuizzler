/**
 * Party-Modus (Pass & Play): 2–6 Spieler an EINEM Handy.
 * Ablauf: Setup → [Übergabe-Screen → 10 Fragen] × Spieler → Spannungs-Auswertung
 */
import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { DuelPlayViewModel } from '../viewmodels/duelPlayViewModel.js';
import { MultiRevealModel } from '../viewmodels/multiRevealModel.js';
import { mountMultiReveal } from './multiReveal.js';
import { mascot, setMood, Mood } from '../ui/mascot.js';
import { avatar, topbar, bindTimePicker, bindCategoryPicker } from '../ui/components.js';
import { esc, onAction, toast } from '../core/dom.js';
import { navigate } from '../core/router.js';
import { mountPlay } from './play.js';
import { PARTY_MIN_PLAYERS, PARTY_MAX_PLAYERS } from '../models/models.js';

const PARTY_AVATARS = ['🦊', '🐼', '🐸', '🦄', '🐯', '🐙', '🐧', '🦁', '🐨', '🐵', '🐳', '🦉'];
const PARTY_COLORS = ['#6c4cff', '#ff8a3d', '#22c55e', '#ec4899', '#2fb4ff', '#eab308'];

// ═════════════════════════════ Setup ═════════════════════════════
export async function PartySetupView(el) {
  const settings = await backend.getSettings();
  let timeMode = settings.timeMode;
  let categories = settings.categories ?? [];
  let count = 2;
  const players = Array.from({ length: PARTY_MAX_PLAYERS }, (_, i) => ({
    name: '',
    avatar: PARTY_AVATARS[i],
    color: PARTY_COLORS[i],
  }));

  el.innerHTML = `
    ${topbar({ title: 'Party-Modus' })}
    <div class="setup-hero">
      ${mascot(Mood.HAPPY, { size: 96 })}
      <div class="bubble left">Alle spielen nacheinander dieselben 10 Fragen an diesem Handy. Danach wird gemeinsam ausgewertet! 📱</div>
    </div>

    <h3 class="section-title">Wie viele Spieler?</h3>
    <div class="count-picker card">
      ${Array.from({ length: PARTY_MAX_PLAYERS - PARTY_MIN_PLAYERS + 1 }, (_, i) => i + PARTY_MIN_PLAYERS)
        .map((n) => `<button class="count-btn" data-action="count" data-n="${n}">${n}</button>`).join('')}
    </div>

    <h3 class="section-title">Spieler (in Spielreihenfolge)</h3>
    <div class="list" data-players></div>

    <h3 class="section-title">Kategorien</h3>
    <div class="card" data-cats></div>

    <h3 class="section-title">Zeit-Modus</h3>
    <div class="card" data-picker></div>

    <div class="sticky-cta">
      <button class="btn-duel compact party" data-action="start"><span class="btn-duel-icon">🎉</span><span class="btn-duel-text">Party starten</span></button>
    </div>
  `;

  const playersEl = el.querySelector('[data-players]');
  const renderPlayers = () => {
    el.querySelectorAll('.count-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.n) === count));
    playersEl.innerHTML = players.slice(0, count).map((p, i) => `
      <div class="party-player card slide-up" style="animation-delay:${i * 40}ms">
        <span class="pp-num">${i + 1}</span>
        <button class="pp-avatar" data-action="avatar" data-i="${i}" aria-label="Avatar wechseln">${avatar(p, 46)}</button>
        <input type="text" maxlength="14" placeholder="Spieler ${i + 1}" value="${esc(p.name)}" data-name="${i}" autocomplete="off" enterkeyhint="next">
      </div>`).join('');
  };
  renderPlayers();

  playersEl.addEventListener('input', (e) => {
    const i = e.target.dataset.name;
    if (i !== undefined) players[Number(i)].name = e.target.value;
  });

  bindTimePicker(el.querySelector('[data-picker]'), timeMode, (tm) => { timeMode = tm; });
  bindCategoryPicker(el.querySelector('[data-cats]'), categories, (c) => { categories = c; });

  return onAction(el, {
    count: (t) => { count = Number(t.dataset.n); haptics.selection(); renderPlayers(); },
    avatar: (t) => {
      const p = players[Number(t.dataset.i)];
      const used = new Set(players.slice(0, count).map((x) => x.avatar));
      let idx = PARTY_AVATARS.indexOf(p.avatar);
      do { idx = (idx + 1) % PARTY_AVATARS.length; } while (used.has(PARTY_AVATARS[idx]) && PARTY_AVATARS[idx] !== p.avatar);
      p.avatar = PARTY_AVATARS[idx];
      haptics.selection();
      t.innerHTML = avatar(p, 46);
    },
    start: async (t) => {
      const chosen = players.slice(0, count).map((p, i) => ({ ...p, name: p.name.trim() || `Spieler ${i + 1}` }));
      const names = chosen.map((p) => p.name.toLowerCase());
      if (new Set(names).size !== names.length) { toast('Bitte unterschiedliche Namen wählen'); return; }
      t.disabled = true;
      haptics.impact('heavy');
      await backend.updateSettings({ timeMode, categories });
      const party = await backend.createParty({ players: chosen, timeMode, categories });
      navigate(`/party/${party.id}`, true);
    },
  });
}

// ═════════════════════════ Spielablauf + Übergabe ═════════════════════════
function orderList(party, highlightId) {
  return `
    <div class="party-order">
      ${party.players.map((p) => {
        const done = !!party.finishedAt[p.id];
        return `<div class="po ${done ? 'done' : ''} ${p.id === highlightId ? 'next' : ''}">
          ${avatar(p, 36)}<small>${esc(p.name)}</small><span>${done ? '✓' : p.id === highlightId ? '▶' : '…'}</span>
        </div>`;
      }).join('')}
    </div>`;
}

export async function PartyPlayView(el, id) {
  let party = await backend.getParty(id);
  if (!party) { navigate('/', true); return; }
  let cleanupPlay = null;
  let justFinished = null;

  const showHandoff = () => {
    cleanupPlay?.(); cleanupPlay = null;
    const next = party.nextPlayer;
    if (!next) return showAllDone();
    const resumed = (party.progress?.[next.id]?.length ?? 0) > 0;
    el.innerHTML = `
      ${topbar({ title: 'Party-Modus' })}
      <div class="handoff">
        ${justFinished ? `<div class="handoff-done pop-in">✅ <b>${esc(justFinished.name)}</b> ist fertig – Antworten versiegelt!</div>` : ''}
        ${orderList(party, next.id)}
        <div class="handoff-card card pop-in">
          <div class="handoff-phone">📱</div>
          <p class="muted">${justFinished ? 'Handy weitergeben an' : 'Los geht\'s mit'}</p>
          <div class="handoff-player">${avatar(next, 84)}<h2>${esc(next.name)}</h2></div>
          <p class="handoff-hint">🙈 Alle anderen: nicht aufs Display schauen!</p>
          ${resumed ? `<p class="demo-note">${party.progress[next.id].length}/10 Fragen bereits beantwortet – es geht dort weiter.</p>` : ''}
          <button class="btn-duel compact party" data-action="go"><span class="btn-duel-icon">▶️</span><span class="btn-duel-text">Ich bin ${esc(next.name)}!</span></button>
        </div>
      </div>`;
    const off = onAction(el, { go: () => { off(); haptics.impact('heavy'); startTurn(next); } });
    cleanupPlay = off;
  };

  const startTurn = async (player) => {
    // Adapter: lässt das Duell-ViewModel gegen die Party-Daten dieses Spielers laufen
    const adapter = {
      getMatch: async () => {
        const p = await backend.getParty(id);
        return { ...p, myFinished: !!p.finishedAt[player.id], myProgress: p.progress[player.id] ?? [], players: { me: player, opponent: player } };
      },
      saveProgress: (_, answers) => backend.savePartyProgress(id, player.id, answers),
      submitAnswers: (_, answers) => backend.submitPartyAnswers(id, player.id, answers),
    };
    const vm = new DuelPlayViewModel(adapter, id);
    await vm.load();
    const others = party.players.filter((p) => p.id !== player.id);
    cleanupPlay = mountPlay(el, vm, {
      vsHTML: `${avatar(player, 28)}<b>${esc(player.name)}</b><span>vs</span>${others.slice(0, 3).map((o) => avatar(o, 24)).join('')}${others.length > 3 ? `<span>+${others.length - 3}</span>` : ''}`,
      exitText: 'Die bisherigen Antworten bleiben gespeichert. Ihr könnt die Party später über den Startbildschirm fortsetzen.',
      onFinished: async () => {
        justFinished = player;
        party = await backend.getParty(id);
        window.scrollTo(0, 0);
        showHandoff();
      },
    });
  };

  const showAllDone = () => {
    cleanupPlay?.(); cleanupPlay = null;
    el.innerHTML = `
      ${topbar({ title: 'Party-Modus' })}
      <div class="wait-stage">
        ${orderList(party, null)}
        <div class="wait-mascot">${mascot(Mood.CELEBRATE, { size: 140 })}</div>
        <div class="card center pop-in">
          <h2>Alle sind fertig! 🔥</h2>
          <p class="muted">Legt das Handy in die Mitte – jetzt wird gemeinsam Frage für Frage ausgewertet.</p>
          <a class="btn-duel compact party pulse" href="#/party/${id}/reveal"><span class="btn-duel-icon">📊</span><span class="btn-duel-text">Zur Auswertung</span></a>
        </div>
      </div>`;
    haptics.notify('success');
  };

  if (party.allFinished) showAllDone();
  else showHandoff();
  return () => cleanupPlay?.();
}

// ═════════════════════════════ Auswertung ═════════════════════════════
export async function PartyRevealView(el, id) {
  const party = await backend.getParty(id);
  if (!party) { navigate('/', true); return; }
  if (!party.allFinished) { navigate(`/party/${id}`, true); return; }
  const model = new MultiRevealModel(party);
  const reveal = mountMultiReveal(el, model, {
    title: 'Party-Auswertung',
    mode: 'local',
    intro: `${party.players.length} Spieler, 10 Fragen. Legt das Handy in die Mitte und fiebert gemeinsam mit!`,
    onFinal: () => backend.markPartyRevealed(id),
    finalActionsHTML: () => `
      <button class="btn-duel compact party" data-action="again"><span class="btn-duel-icon">🔁</span><span class="btn-duel-text">Nochmal spielen</span></button>
      <a class="btn-secondary block" href="#/">Zum Start</a>`,
    actions: {
      again: async (t) => {
        t.disabled = true;
        haptics.impact('heavy');
        const p = await backend.createParty({
          players: party.players.map(({ name, avatar: av, color }) => ({ name, avatar: av, color })),
          timeMode: party.timeMode,
          categories: party.categories ?? [],
        });
        navigate(`/party/${p.id}`);
      },
    },
  });
  return () => reveal.destroy();
}
