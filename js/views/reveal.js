import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { RevealViewModel } from '../viewmodels/revealViewModel.js';
import { mascot, setMood, Mood } from '../ui/mascot.js';
import { avatar, confetti } from '../ui/components.js';
import { esc, fmt, fmtValue, onAction, animateNumber, pct } from '../core/dom.js';
import { navigate } from '../core/router.js';
import { QuestionType } from '../models/models.js';

function answerText(q, a) {
  if (a.value === null || a.value === undefined) return a.timedOut ? '⏰ Keine Antwort' : '—';
  if (q.type === QuestionType.MULTIPLE_CHOICE) return esc(q.options[a.value]);
  return esc(fmtValue(q, a.value));
}

function solutionText(q) {
  return q.type === QuestionType.MULTIPLE_CHOICE ? esc(q.options[q.correctIndex]) : esc(fmtValue(q, q.answer));
}

function deviation(q, a) {
  if (q.type !== QuestionType.ESTIMATE || a.value == null) return '';
  const d = a.value - q.answer;
  if (d === 0) return '<small class="dev exact">Exakt! 🎯</small>';
  return `<small class="dev">${d > 0 ? '+' : '−'}${esc(fmtValue(q, Math.abs(d)))} daneben</small>`;
}

function verdictText(vm, story) {
  const opp = esc(vm.opp.name);
  switch (story.leadChange) {
    case 'overtake-me': return '🚀 Du überholst!';
    case 'overtake-opp': return `😱 ${opp} zieht vorbei!`;
    case 'lead-me': return '💪 Du gehst in Führung!';
    case 'lead-opp': return `👀 ${opp} geht in Führung!`;
    case 'tie': return '⚖️ Gleichstand!';
  }
  if (story.roundWinner === 'me') return story.leader === 'me' ? '📈 Du baust die Führung aus!' : '🔥 Du holst auf!';
  if (story.roundWinner === 'opp') return story.leader === 'opp' ? `📈 ${opp} baut die Führung aus!` : `😬 ${opp} holt auf!`;
  return '🤝 Punktgleich in dieser Runde';
}

export async function RevealView(el, id) {
  const vm = new RevealViewModel(backend, id);
  await vm.load();
  if (!vm.ready) { navigate(`/wait/${id}`, true); return; }

  const { me, opp } = vm;
  el.classList.add('reveal-screen');
  el.innerHTML = `
    <header class="topbar">
      <a class="icon-btn" href="#/" aria-label="Zum Start">‹</a>
      <h1 class="topbar-title">Auswertung</h1>
      <button class="text-btn" data-action="skip">Alles zeigen</button>
    </header>

    <div class="rv-stage">
      <div class="rv-col me" style="--bar:#6c4cff;--bar2:#a48bff">
        <div class="rv-crown">👑</div>
        <div class="rv-score" data-score="me">0</div>
        <div class="rv-track"><div class="rv-fill" data-fill="me"><span class="rv-delta" data-delta="me"></span></div></div>
        <div class="rv-player">${avatar(me, 34)}<b>Du</b></div>
      </div>
      <div class="rv-mid">
        <div class="rv-round" data-round>0/10</div>
        <div class="rv-mascot">${mascot(Mood.WOW, { size: 92 })}</div>
      </div>
      <div class="rv-col opp" style="--bar:${esc(opp.color)};--bar2:${esc(opp.color)}aa">
        <div class="rv-crown">👑</div>
        <div class="rv-score" data-score="opp">0</div>
        <div class="rv-track"><div class="rv-fill" data-fill="opp"><span class="rv-delta" data-delta="opp"></span></div></div>
        <div class="rv-player">${avatar(opp, 34)}<b>${esc(opp.name)}</b></div>
      </div>
    </div>

    <div class="rv-card card" data-card>
      <h2>🥁 Spannungs-Auswertung</h2>
      <p class="muted">${vm.alreadyRevealed ? 'Schau dir das Duell nochmal Frage für Frage an.' : `Du und ${esc(opp.name)} habt alle 10 Fragen beantwortet. Wer liegt vorne? Tippe auf „Los geht's“ und fiebere Frage für Frage mit!`}</p>
    </div>

    <div class="rv-actions" data-actions>
      <button class="btn-primary block big" data-action="next">Los geht's! 🥁</button>
    </div>
  `;

  const $ = (s) => el.querySelector(s);
  const stage = $('.rv-mid');
  const card = $('[data-card]');
  const nextBtn = () => el.querySelector('[data-action="next"]');
  let prevScore = { me: 0, opp: 0 };
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  const setBars = (step, animate = true) => {
    const s = vm.scoreAt(step);
    for (const k of ['me', 'opp']) {
      const fill = $(`[data-fill="${k}"]`);
      fill.style.transition = animate ? '' : 'none';
      fill.style.height = `${(s[k] / vm.scale) * 100}%`;
      animateNumber($(`[data-score="${k}"]`), prevScore[k], s[k], animate ? 900 : 1);
    }
    const leader = vm.leaderAt(step);
    el.querySelector('.rv-col.me').classList.toggle('leading', leader === 'me');
    el.querySelector('.rv-col.opp').classList.toggle('leading', leader === 'opp');
    prevScore = s;
  };

  const showDelta = (k, pts) => {
    const d = $(`[data-delta="${k}"]`);
    d.textContent = `+${pts}`;
    d.className = 'rv-delta';
    void d.offsetWidth;
    d.classList.add('show', pts === 0 ? 'zero' : 'pos');
  };

  const renderRound = () => {
    const r = vm.round;
    const q = r.question;
    const story = vm.roundStory;
    $('[data-round]').textContent = `${vm.step + 1}/${vm.total}`;
    const cls = (a, b) => (a.points > b.points ? 'win' : a.points < b.points ? 'lose' : 'even');
    card.innerHTML = `
      <div class="rv-q fade-in">
        <div class="q-meta"><span class="tag">Frage ${vm.step + 1} · ${esc(q.category)}</span>
          <span class="tag ${q.type === QuestionType.ESTIMATE ? 'tag-est' : 'tag-mc'}">${q.type === QuestionType.ESTIMATE ? '🎯 Schätzen' : '🧠 Wissen'}</span></div>
        <p class="rv-q-text">${esc(q.text)}</p>
        <div class="rv-solution">✅ Lösung: <b>${solutionText(q)}</b></div>
        <div class="rv-answers">
          <div class="rv-ans ${cls(r.mine, r.theirs)}">
            <span class="who">Du</span>
            <span class="what">${answerText(q, r.mine)}</span>${deviation(q, r.mine)}
            <span class="pts">${r.mine.correct ? '✓' : '✗'} +${r.mine.points}</span>
          </div>
          <div class="rv-ans ${cls(r.theirs, r.mine)}">
            <span class="who">${esc(opp.name)}</span>
            <span class="what">${answerText(q, r.theirs)}</span>${deviation(q, r.theirs)}
            <span class="pts">${r.theirs.correct ? '✓' : '✗'} +${r.theirs.points}</span>
          </div>
        </div>
        <div class="rv-verdict" data-verdict>&nbsp;</div>
        ${q.fact ? `<p class="rv-fact">💡 ${esc(q.fact)}</p>` : ''}
      </div>`;

    const btn = nextBtn();
    btn.disabled = true;
    btn.textContent = vm.step === vm.total - 1 ? 'Zum Endergebnis 🏁' : 'Weiter ▶';
    setMood(stage, Mood.THINKING);

    later(() => {
      setBars(vm.step);
      showDelta('me', r.mine.points);
      showDelta('opp', r.theirs.points);
      haptics.impact(r.mine.points + r.theirs.points >= 150 ? 'heavy' : 'medium');
    }, 500);

    later(() => {
      const v = $('[data-verdict]');
      if (v) { v.textContent = verdictText(vm, story); v.classList.add('pop-in'); }
      const big = story.leadChange?.startsWith('overtake');
      if (story.leadChange === 'overtake-me' || story.leadChange === 'lead-me') { setMood(stage, Mood.CELEBRATE); haptics.notify('success'); }
      else if (story.leadChange === 'overtake-opp' || story.leadChange === 'lead-opp') { setMood(stage, Mood.NERVOUS); haptics.notify('warning'); }
      else if (story.roundWinner === 'me') setMood(stage, Mood.HAPPY);
      else if (story.roundWinner === 'opp') setMood(stage, Mood.SAD);
      else setMood(stage, Mood.WOW);
      if (big) el.querySelector('.rv-stage').classList.add('shake');
      later(() => el.querySelector('.rv-stage')?.classList.remove('shake'), 500);
      btn.disabled = false;
    }, 1450);
  };

  const renderFinal = () => {
    timers.forEach(clearTimeout);
    $('[data-round]').textContent = 'Ende';
    setBars(vm.total - 1, true);
    const o = vm.outcome;
    const title = o === 'win' ? 'Du gewinnst! 🏆' : o === 'loss' ? `${esc(opp.name)} gewinnt!` : 'Unentschieden! 🤝';
    const sub = o === 'win'
      ? `Stark! ${vm.totalMine - vm.totalOpp} Punkte Vorsprung.`
      : o === 'loss' ? `${vm.totalOpp - vm.totalMine <= 60 ? 'Knapp ' : ''}${vm.totalOpp - vm.totalMine} Punkte gefehlt – Revanche?` : 'Punktgleich – das schreit nach Revanche!';
    card.innerHTML = `
      <div class="rv-final pop-in ${o}">
        <h2>${title}</h2>
        <p class="muted">${sub}</p>
        <div class="final-grid">
          <div class="fg-head"></div><div class="fg-head">Du</div><div class="fg-head">${esc(opp.name)}</div>
          <div>Punkte</div><div class="${vm.totalMine >= vm.totalOpp ? 'best' : ''}"><b>${fmt(vm.totalMine)}</b></div><div class="${vm.totalOpp >= vm.totalMine ? 'best' : ''}"><b>${fmt(vm.totalOpp)}</b></div>
          <div>Treffer</div><div>${vm.hitsMine}/${vm.total}</div><div>${vm.hitsOpp}/${vm.total}</div>
          <div>Trefferquote</div><div>${pct(vm.hitsMine / vm.total)}</div><div>${pct(vm.hitsOpp / vm.total)}</div>
        </div>
      </div>`;
    $('[data-actions]').classList.add('static');
    $('[data-actions]').innerHTML = `
      <button class="btn-duel compact" data-action="rematch"><span class="btn-duel-icon">⚔️</span><span class="btn-duel-text">Revanche</span></button>
      <a class="btn-secondary block" href="#/">Zum Start</a>`;
    if (o === 'win') { setMood(stage, Mood.CELEBRATE); haptics.notify('success'); confetti(); }
    else if (o === 'loss') { setMood(stage, Mood.SAD); haptics.notify('error'); }
    else { setMood(stage, Mood.WOW); haptics.notify('warning'); }
  };

  const unsub = vm.subscribe((type) => {
    if (type === 'step') renderRound();
    if (type === 'final') renderFinal();
  });

  const off = onAction(el, {
    next: () => { haptics.selection(); vm.next(); },
    skip: () => { if (vm.phase !== 'final') vm.skip(); },
    rematch: async (t) => {
      t.disabled = true;
      haptics.impact('heavy');
      const m = await backend.createMatch({ opponentId: opp.id, timeMode: vm.match.timeMode, categories: vm.match.categories ?? [] });
      navigate(`/play/${m.id}`);
    },
  });

  return () => { timers.forEach(clearTimeout); unsub(); off(); };
}
