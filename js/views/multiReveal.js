/**
 * Mehrspieler-Spannungs-Auswertung (2–8 Spieler): ein Balken pro Spieler,
 * Frage für Frage. Wird vom Party-Modus und vom Online-Modus genutzt.
 *
 * mode:
 *  - 'local'  → „Weiter“ schaltet direkt weiter (Party-Modus)
 *  - 'host'   → „Weiter“ ruft onStep(step) auf; die Anzeige folgt per goTo() (Online-Host)
 *  - 'remote' → kein Button; die Anzeige folgt per goTo() dem Host (Online-Mitspieler)
 */
import { haptics } from '../services/haptics.js';
import { mascot, setMood, Mood } from '../ui/mascot.js';
import { avatar, confetti } from '../ui/components.js';
import { esc, fmt, fmtValue, onAction, animateNumber, pct } from '../core/dom.js';
import { QuestionType } from '../models/models.js';

const MEDALS = ['🥇', '🥈', '🥉'];

function answerText(q, a) {
  if (a.value === null || a.value === undefined) return a.timedOut ? '⏰ keine Antwort' : '—';
  if (q.type === QuestionType.MULTIPLE_CHOICE) return esc(q.options[a.value]);
  return esc(fmtValue(q, a.value));
}

export function mountMultiReveal(el, model, {
  title = 'Auswertung',
  mode = 'local',
  controllerName = 'Host',
  highlightId = null,
  onStep = () => {},
  onFinal = () => {},
  finalActionsHTML = () => '<a class="btn-secondary block" href="#/">Zum Start</a>',
  actions = {},
  intro = '',
  topRight = null,
}) {
  const n = model.players.length;
  const nextBtnHTML = (label) => mode === 'remote'
    ? `<div class="remote-control-note">🎮 <b>${esc(controllerName)}</b> steuert die Auswertung – schaut gemeinsam hin!</div>`
    : `<button class="btn-primary block big" data-action="next">${label}</button>`;

  el.innerHTML = `
    <header class="topbar">
      <a class="icon-btn" href="#/" aria-label="Zum Start">‹</a>
      <h1 class="topbar-title">${esc(title)}</h1>
      ${topRight ?? (mode === 'remote' ? '<span class="icon-btn ghost"></span>' : '<button class="text-btn" data-action="skip">Alles zeigen</button>')}
    </header>

    <div class="prv-stage card" style="--n:${n}">
      <div class="prv-top">
        <div class="rv-round" data-round>0/${model.total}</div>
        <div class="prv-mascot">${mascot(Mood.WOW, { size: 56 })}</div>
      </div>
      <div class="prv-cols">
        ${model.players.map((p) => `
          <div class="rv-col prv-col ${p.id === highlightId ? 'is-me' : ''}" data-col="${esc(p.id)}" style="--bar:${esc(p.color)};--bar2:${esc(p.color)}aa">
            <div class="rv-crown">👑</div>
            <div class="rv-score" data-score="${esc(p.id)}">0</div>
            <div class="rv-track"><div class="rv-fill" data-fill="${esc(p.id)}"><span class="rv-delta" data-delta="${esc(p.id)}"></span></div></div>
            <div class="rv-player">${avatar(p, n > 4 ? 28 : 34)}<b>${esc(p.id === highlightId ? 'Du' : p.name)}</b></div>
          </div>`).join('')}
      </div>
    </div>

    <div class="rv-card card" data-card>
      <h2>🥁 Wer hat am meisten gewusst?</h2>
      <p class="muted">${intro || `${n} Spieler, ${model.total} Fragen. Fiebert gemeinsam mit, wie die Balken wachsen!`}</p>
    </div>
    <div class="rv-actions ${mode === 'remote' ? 'static' : ''}" data-actions>${nextBtnHTML("Los geht's! 🥁")}</div>
  `;

  const $ = (s) => el.querySelector(s);
  const byId = (attr, id) => el.querySelector(`[${attr}="${CSS.escape(id)}"]`);
  const stage = $('.prv-top');
  const card = $('[data-card]');
  let timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
  let current = -1;
  let prev = model.scoreAt(-1);

  const setBars = (step) => {
    const s = model.scoreAt(step);
    const leaders = model.leadersAt(step);
    for (const p of model.players) {
      byId('data-fill', p.id).style.height = `${(s[p.id] / model.scale) * 100}%`;
      animateNumber(byId('data-score', p.id), prev[p.id], s[p.id], 900);
      byId('data-col', p.id).classList.toggle('leading', leaders.includes(p.id));
    }
    prev = s;
  };

  const showDelta = (pid, pts) => {
    const d = byId('data-delta', pid);
    d.textContent = `+${pts}`;
    d.className = 'rv-delta';
    void d.offsetWidth;
    d.classList.add('show', pts === 0 ? 'zero' : 'pos');
  };

  const name = (p) => esc(p.id === highlightId ? 'Du' : p.name);
  const verdict = (story) => {
    const lc = story.leadChange;
    if (lc?.type === 'overtake') return `🚀 ${name(lc.player)} ${lc.player.id === highlightId ? 'übernimmst' : 'übernimmt'} die Führung!`;
    if (lc?.type === 'lead') return `💪 ${name(lc.player)} ${lc.player.id === highlightId ? 'gehst' : 'geht'} in Führung!`;
    if (lc?.type === 'tie') return `⚖️ Gleichstand an der Spitze: ${lc.players.map(name).join(' & ')}`;
    if (!story.roundBest.length) return '😅 Niemand hat gepunktet!';
    if (story.roundBest.length === model.players.length) return '🤝 Alle gleich gut in dieser Runde!';
    return `⭐ Rundensieg: ${story.roundBest.map(name).join(' & ')}`;
  };

  const setActions = (html) => { $('[data-actions]').innerHTML = html; };

  const renderRound = (step) => {
    const r = model.rounds[step];
    const q = r.question;
    const story = model.storyAt(step);
    $('[data-round]').textContent = `${step + 1}/${model.total}`;
    const best = new Set(story.roundBest.map((p) => p.id));
    card.innerHTML = `
      <div class="rv-q fade-in">
        <div class="q-meta"><span class="tag">Frage ${step + 1} · ${esc(q.category)}</span>
          <span class="tag ${q.type === QuestionType.ESTIMATE ? 'tag-est' : 'tag-mc'}">${q.type === QuestionType.ESTIMATE ? '🎯 Schätzen' : '🧠 Wissen'}</span></div>
        <p class="rv-q-text">${esc(q.text)}</p>
        <div class="rv-solution">✅ Lösung: <b>${q.type === QuestionType.MULTIPLE_CHOICE ? esc(q.options[q.correctIndex]) : esc(fmtValue(q, q.answer))}</b></div>
        <div class="prv-answers">
          ${model.players.map((p) => {
            const a = r.results[p.id];
            return `<div class="prv-ans ${best.has(p.id) ? 'win' : ''} ${p.id === highlightId ? 'me' : ''}">
              ${avatar(p, 30)}
              <span class="who">${name(p)}</span>
              <span class="what">${answerText(q, a)}</span>
              <span class="pts">+${a.points}</span>
            </div>`;
          }).join('')}
        </div>
        <div class="rv-verdict" data-verdict>&nbsp;</div>
        ${q.fact ? `<p class="rv-fact">💡 ${esc(q.fact)}</p>` : ''}
      </div>`;
    setActions(nextBtnHTML(step === model.total - 1 ? 'Zum Endergebnis 🏁' : 'Weiter ▶'));
    const btn = $('[data-action="next"]');
    if (btn) btn.disabled = true;
    setMood(stage, Mood.THINKING);

    later(() => {
      setBars(step);
      for (const p of model.players) showDelta(p.id, r.results[p.id].points);
      haptics.impact('medium');
    }, 450);
    later(() => {
      const v = $('[data-verdict]');
      if (v) { v.textContent = verdict(story); v.classList.add('pop-in'); }
      const meLeads = highlightId && story.leadChange?.player?.id === highlightId;
      if (story.leadChange?.type === 'overtake') { setMood(stage, Mood.CELEBRATE); haptics.notify(meLeads || !highlightId ? 'success' : 'warning'); $('.prv-stage').classList.add('shake'); }
      else if (story.leadChange) { setMood(stage, Mood.WOW); haptics.notify('success'); }
      else if (!story.roundBest.length) setMood(stage, Mood.SAD);
      else setMood(stage, Mood.HAPPY);
      later(() => $('.prv-stage')?.classList.remove('shake'), 500);
      if (btn) btn.disabled = false;
    }, 1400);
  };

  const renderFinal = () => {
    clearTimers();
    $('[data-round]').textContent = 'Ende';
    setBars(model.total - 1);
    const w = model.winners;
    const iWon = highlightId && w.some((p) => p.id === highlightId);
    const title = w.length === 1
      ? (w[0].id === highlightId ? '🏆 Du gewinnst!' : `🏆 ${esc(w[0].name)} gewinnt!`)
      : `🤝 Gleichstand: ${w.map(name).join(' & ')}`;
    card.innerHTML = `
      <div class="rv-final pop-in win">
        <h2>${title}</h2>
        <div class="party-ranking">
          ${model.ranking.map((r) => `
            <div class="pr-row ${r.rank === 1 ? 'first' : ''} ${r.player.id === highlightId ? 'me' : ''}">
              <span class="pr-rank">${MEDALS[r.rank - 1] ?? r.rank}</span>
              ${avatar(r.player, 36)}
              <span class="pr-name"><b>${name(r.player)}</b><small>${r.hits}/${model.total} Treffer · ${pct(r.hits / model.total)}</small></span>
              <span class="pr-points">${fmt(r.points)}</span>
            </div>`).join('')}
        </div>
      </div>`;
    const a = $('[data-actions]');
    a.classList.add('static');
    a.innerHTML = finalActionsHTML(model);
    if (!highlightId || iWon) { setMood(stage, Mood.CELEBRATE); haptics.notify('success'); confetti(); }
    else { setMood(stage, Mood.SAD); haptics.notify('error'); }
    el.querySelector('.skip-btn, [data-action="skip"]')?.remove();
  };

  /** Springt zu einem Schritt (-1 Intro, 0…total-1 Fragen, total = Ende) */
  const goTo = (step) => {
    if (step === current) return;
    if (current >= model.total) return;
    clearTimers();
    current = step;
    if (step < 0) return;
    if (step >= model.total) { renderFinal(); onFinal(); return; }
    renderRound(step);
  };

  const off = onAction(el, {
    next: () => {
      haptics.selection();
      if (mode === 'host') onStep(current + 1);
      else goTo(current + 1);
    },
    skip: () => {
      if (mode === 'host') onStep(model.total);
      else goTo(model.total);
    },
    ...actions,
  });

  return { goTo, get step() { return current; }, destroy: () => { clearTimers(); off(); } };
}
