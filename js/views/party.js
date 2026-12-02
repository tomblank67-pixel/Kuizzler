/**
 * Party-Modus (Pass & Play): 2–6 Spieler an EINEM Handy.
 * Ablauf: Setup → [Übergabe-Screen → 10 Fragen] × Spieler → Spannungs-Auswertung
 */
import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { DuelPlayViewModel } from '../viewmodels/duelPlayViewModel.js';
import { PartyRevealViewModel } from '../viewmodels/partyRevealViewModel.js';
import { mascot, setMood, Mood } from '../ui/mascot.js';
import { avatar, topbar, bindTimePicker, confetti } from '../ui/components.js';
import { esc, fmt, fmtValue, onAction, animateNumber, pct, toast } from '../core/dom.js';
import { navigate } from '../core/router.js';
import { mountPlay } from './play.js';
import { QuestionType, PARTY_MIN_PLAYERS, PARTY_MAX_PLAYERS } from '../models/models.js';

const PARTY_AVATARS = ['🦊', '🐼', '🐸', '🦄', '🐯', '🐙', '🐧', '🦁', '🐨', '🐵', '🐳', '🦉'];
const PARTY_COLORS = ['#6c4cff', '#ff8a3d', '#22c55e', '#ec4899', '#2fb4ff', '#eab308'];
const MEDALS = ['🥇', '🥈', '🥉'];

// ═════════════════════════════ Setup ═════════════════════════════
export async function PartySetupView(el) {
  const settings = await backend.getSettings();
  let timeMode = settings.timeMode;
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
      await backend.updateSettings({ timeMode });
      const party = await backend.createParty({ players: chosen, timeMode });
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
function answerText(q, a) {
  if (a.value === null || a.value === undefined) return a.timedOut ? '⏰ keine Antwort' : '—';
  if (q.type === QuestionType.MULTIPLE_CHOICE) return esc(q.options[a.value]);
  return esc(fmtValue(q, a.value));
}

export async function PartyRevealView(el, id) {
  const vm = new PartyRevealViewModel(backend, id);
  await vm.load();
  if (!vm.ready) { navigate(`/party/${id}`, true); return; }
  const n = vm.players.length;

  el.innerHTML = `
    <header class="topbar">
      <a class="icon-btn" href="#/" aria-label="Zum Start">‹</a>
      <h1 class="topbar-title">Party-Auswertung</h1>
      <button class="text-btn" data-action="skip">Alles zeigen</button>
    </header>

    <div class="prv-stage card" style="--n:${n}">
      <div class="prv-top">
        <div class="rv-round" data-round>0/10</div>
        <div class="prv-mascot">${mascot(Mood.WOW, { size: 56 })}</div>
      </div>
      <div class="prv-cols">
        ${vm.players.map((p) => `
          <div class="rv-col prv-col" data-col="${p.id}" style="--bar:${esc(p.color)};--bar2:${esc(p.color)}aa">
            <div class="rv-crown">👑</div>
            <div class="rv-score" data-score="${p.id}">0</div>
            <div class="rv-track"><div class="rv-fill" data-fill="${p.id}"><span class="rv-delta" data-delta="${p.id}"></span></div></div>
            <div class="rv-player">${avatar(p, n > 4 ? 28 : 34)}<b>${esc(p.name)}</b></div>
          </div>`).join('')}
      </div>
    </div>

    <div class="rv-card card" data-card>
      <h2>🥁 Wer hat am meisten gewusst?</h2>
      <p class="muted">${n} Spieler, 10 Fragen. Tippt auf „Los geht's“ und fiebert gemeinsam mit, wie die Balken wachsen!</p>
    </div>
    <div class="rv-actions" data-actions>
      <button class="btn-primary block big" data-action="next">Los geht's! 🥁</button>
    </div>
  `;

  const $ = (s) => el.querySelector(s);
  const stage = $('.prv-top');
  const card = $('[data-card]');
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  let prev = vm.scoreAt(-1);

  const setBars = (step) => {
    const s = vm.scoreAt(step);
    const leaders = vm.leadersAt(step);
    for (const p of vm.players) {
      $(`[data-fill="${p.id}"]`).style.height = `${(s[p.id] / vm.scale) * 100}%`;
      animateNumber($(`[data-score="${p.id}"]`), prev[p.id], s[p.id], 900);
      $(`[data-col="${p.id}"]`).classList.toggle('leading', leaders.includes(p.id));
    }
    prev = s;
  };

  const showDelta = (pid, pts) => {
    const d = $(`[data-delta="${pid}"]`);
    d.textContent = `+${pts}`;
    d.className = 'rv-delta';
    void d.offsetWidth;
    d.classList.add('show', pts === 0 ? 'zero' : 'pos');
  };

  const verdict = (story) => {
    const lc = story.leadChange;
    if (lc?.type === 'overtake') return `🚀 ${esc(lc.player.name)} übernimmt die Führung!`;
    if (lc?.type === 'lead') return `💪 ${esc(lc.player.name)} geht in Führung!`;
    if (lc?.type === 'tie') return `⚖️ Gleichstand an der Spitze: ${lc.players.map((p) => esc(p.name)).join(' & ')}`;
    if (!story.roundBest.length) return '😅 Niemand hat gepunktet!';
    if (story.roundBest.length === vm.players.length) return '🤝 Alle gleich gut in dieser Runde!';
    return `⭐ Rundensieg: ${story.roundBest.map((p) => esc(p.name)).join(' & ')}`;
  };

  const renderRound = () => {
    const r = vm.round;
    const q = r.question;
    const story = vm.roundStory;
    $('[data-round]').textContent = `${vm.step + 1}/${vm.total}`;
    const best = new Set(story.roundBest.map((p) => p.id));
    card.innerHTML = `
      <div class="rv-q fade-in">
        <div class="q-meta"><span class="tag">Frage ${vm.step + 1} · ${esc(q.category)}</span>
          <span class="tag ${q.type === QuestionType.ESTIMATE ? 'tag-est' : 'tag-mc'}">${q.type === QuestionType.ESTIMATE ? '🎯 Schätzen' : '🧠 Wissen'}</span></div>
        <p class="rv-q-text">${esc(q.text)}</p>
        <div class="rv-solution">✅ Lösung: <b>${q.type === QuestionType.MULTIPLE_CHOICE ? esc(q.options[q.correctIndex]) : esc(fmtValue(q, q.answer))}</b></div>
        <div class="prv-answers">
          ${vm.players.map((p) => {
            const a = r.results[p.id];
            return `<div class="prv-ans ${best.has(p.id) ? 'win' : ''}">
              ${avatar(p, 30)}
              <span class="who">${esc(p.name)}</span>
              <span class="what">${answerText(q, a)}</span>
              <span class="pts">+${a.points}</span>
            </div>`;
          }).join('')}
        </div>
        <div class="rv-verdict" data-verdict>&nbsp;</div>
      </div>`;
    const btn = $('[data-action="next"]');
    btn.disabled = true;
    btn.textContent = vm.step === vm.total - 1 ? 'Zum Endergebnis 🏁' : 'Weiter ▶';
    setMood(stage, Mood.THINKING);

    later(() => {
      setBars(vm.step);
      for (const p of vm.players) showDelta(p.id, r.results[p.id].points);
      haptics.impact('medium');
    }, 450);
    later(() => {
      const v = $('[data-verdict]');
      if (v) { v.textContent = verdict(story); v.classList.add('pop-in'); }
      if (story.leadChange?.type === 'overtake') { setMood(stage, Mood.CELEBRATE); haptics.notify('warning'); el.querySelector('.prv-stage').classList.add('shake'); }
      else if (story.leadChange) { setMood(stage, Mood.WOW); haptics.notify('success'); }
      else if (!story.roundBest.length) setMood(stage, Mood.SAD);
      else setMood(stage, Mood.HAPPY);
      later(() => el.querySelector('.prv-stage')?.classList.remove('shake'), 500);
      btn.disabled = false;
    }, 1400);
  };

  const renderFinal = () => {
    timers.forEach(clearTimeout);
    $('[data-round]').textContent = 'Ende';
    setBars(vm.total - 1);
    const w = vm.winners;
    const title = w.length === 1 ? `🏆 ${esc(w[0].name)} gewinnt!` : `🤝 Gleichstand: ${w.map((p) => esc(p.name)).join(' & ')}`;
    card.innerHTML = `
      <div class="rv-final pop-in win">
        <h2>${title}</h2>
        <div class="party-ranking">
          ${vm.ranking.map((r) => `
            <div class="pr-row ${r.rank === 1 ? 'first' : ''}">
              <span class="pr-rank">${MEDALS[r.rank - 1] ?? r.rank}</span>
              ${avatar(r.player, 36)}
              <span class="pr-name"><b>${esc(r.player.name)}</b><small>${r.hits}/10 Treffer · ${pct(r.hits / 10)}</small></span>
              <span class="pr-points">${fmt(r.points)}</span>
            </div>`).join('')}
        </div>
      </div>`;
    const actions = $('[data-actions]');
    actions.classList.add('static');
    actions.innerHTML = `
      <button class="btn-duel compact party" data-action="again"><span class="btn-duel-icon">🔁</span><span class="btn-duel-text">Nochmal spielen</span></button>
      <a class="btn-secondary block" href="#/">Zum Start</a>`;
    setMood(stage, Mood.CELEBRATE);
    haptics.notify('success');
    confetti();
  };

  const unsub = vm.subscribe((type) => {
    if (type === 'step') renderRound();
    if (type === 'final') renderFinal();
  });

  const off = onAction(el, {
    next: () => { haptics.selection(); vm.next(); },
    skip: () => { if (vm.phase !== 'final') vm.skip(); },
    again: async (t) => {
      t.disabled = true;
      haptics.impact('heavy');
      const p = await backend.createParty({
        players: vm.players.map(({ name, avatar: av, color }) => ({ name, avatar: av, color })),
        timeMode: vm.party.timeMode,
      });
      navigate(`/party/${p.id}`);
    },
  });
  return () => { timers.forEach(clearTimeout); unsub(); off(); };
}
