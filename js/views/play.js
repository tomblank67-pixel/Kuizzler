import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { DuelPlayViewModel } from '../viewmodels/duelPlayViewModel.js';
import { mascot, setMood, Mood } from '../ui/mascot.js';
import { avatar, confirmSheet } from '../ui/components.js';
import { esc, fmt, onAction } from '../core/dom.js';
import { navigate } from '../core/router.js';
import { QuestionType, TimeMode } from '../models/models.js';

const RING = 2 * Math.PI * 22;

const LOCK_LINES = ['Eingeloggt! 🔒', 'Notiert – bleibt geheim! 🤫', 'Ab in den Tresor! 🔐', 'Gespeichert! Weiter geht\'s!', 'Psst… verrate ich nicht! 🤐'];
const THINK_LINES = ['Hmm… knifflig!', 'Ich drück dir die Daumen!', 'Du schaffst das!', 'Denk nach… 🤔', 'Ich weiß es… sag ich aber nicht! 😏'];

function estimateDisplay(q, v) {
  return q.isYear ? String(v) : fmt(v);
}

function questionHTML(vm) {
  const q = vm.question;
  const head = `
    <div class="q-card pop-in">
      <div class="q-meta">
        <span class="tag">${esc(q.category)}</span>
        <span class="tag ${q.type === QuestionType.ESTIMATE ? 'tag-est' : 'tag-mc'}">${q.type === QuestionType.ESTIMATE ? '🎯 Schätzfrage' : '🧠 Wissen'}</span>
      </div>
      <h2 class="q-text">${esc(q.text)}</h2>
    </div>`;

  if (q.type === QuestionType.MULTIPLE_CHOICE) {
    return `${head}
      <div class="options">
        ${q.options.map((o, i) => `
          <button class="option slide-up" style="animation-delay:${80 + i * 60}ms" data-action="pick" data-i="${i}">
            <span class="opt-letter">${'ABCD'[i]}</span><span class="opt-text">${esc(o)}</span>
          </button>`).join('')}
      </div>`;
  }

  return `${head}
    <div class="estimate card slide-up">
      <div class="est-value">
        <input class="est-input" type="text" inputmode="numeric" value="${estimateDisplay(q, vm.estimate)}" style="width:${estimateDisplay(q, vm.estimate).length + 1}ch" aria-label="Deine Schätzung">
        ${q.unit ? `<span class="est-unit">${esc(q.unit)}</span>` : ''}
      </div>
      <div class="est-slider-row">
        <button class="round-btn" data-action="dec" aria-label="Weniger">−</button>
        <input class="est-slider" type="range" min="${q.min}" max="${q.max}" step="${q.step}" value="${vm.estimate}" aria-label="Schätzung">
        <button class="round-btn" data-action="inc" aria-label="Mehr">+</button>
      </div>
      <div class="est-range"><span>${estimateDisplay(q, q.min)}</span><span>${estimateDisplay(q, q.max)}</span></div>
      <button class="btn-primary block" data-action="submit-estimate">Schätzung einloggen 🔒</button>
    </div>`;
}

export async function DuelPlayView(el, id) {
  const vm = new DuelPlayViewModel(backend, id);
  await vm.load();
  if (vm.phase === 'finished') { navigate(`/wait/${id}`, true); return; }
  const opp = vm.opponent;
  return mountPlay(el, vm, {
    vsHTML: `${avatar(vm.match.players.me, 28)}<span>vs</span>${avatar(opp, 28)}<b>${esc(opp.name)}</b>`,
    onFinished: () => navigate(`/wait/${id}`, true),
  });
}

/**
 * Gemeinsamer Spiel-Bildschirm für Duell & Party-Modus.
 * @param {{vsHTML:string, onFinished:Function, onExit?:Function, exitText?:string}} opts
 */
export function mountPlay(el, vm, { vsHTML, onFinished, onExit = () => navigate('/'), exitText }) {
  el.innerHTML = `
    <header class="play-top">
      <button class="icon-btn" data-action="exit" aria-label="Spiel verlassen">✕</button>
      <div class="play-vs">${vsHTML}</div>
      <div class="timer-slot">
        ${vm.timed ? `
          <div class="timer" data-urgency="ok">
            <svg viewBox="0 0 52 52"><circle class="t-bg" cx="26" cy="26" r="22"/><circle class="t-fg" cx="26" cy="26" r="22" stroke-dasharray="${RING}" stroke-dashoffset="0"/></svg>
            <span class="t-num">${vm.match.timeMode.seconds}</span>
          </div>` : `<span class="chip static">😌 ${TimeMode.shortLabel(vm.match.timeMode)}</span>`}
      </div>
    </header>
    <div class="progress-dots">${vm.match.questions.map((_, i) => `<i data-dot="${i}"></i>`).join('')}</div>
    <div class="play-mascot">
      ${mascot(Mood.THINKING, { size: 74 })}
      <div class="bubble left small" data-bubble>Frage 1 von 10</div>
    </div>
    <div class="q-area"></div>
    <p class="secret-note">🤫 Dein Punktestand bleibt bis zur Auswertung geheim</p>
  `;

  const qArea = el.querySelector('.q-area');
  const bubble = el.querySelector('[data-bubble]');
  const mascotHost = el.querySelector('.play-mascot');
  const timerEl = el.querySelector('.timer');

  const updateDots = () => {
    el.querySelectorAll('[data-dot]').forEach((d, i) => {
      d.className = i < vm.index ? 'done' : i === vm.index ? 'current' : '';
    });
  };

  const syncEstimate = () => {
    const q = vm.question;
    const input = qArea.querySelector('.est-input');
    const slider = qArea.querySelector('.est-slider');
    if (input && document.activeElement !== input) {
      input.value = estimateDisplay(q, vm.estimate);
      input.style.width = `${input.value.length + 1}ch`;
    }
    if (slider) slider.value = vm.estimate;
  };

  const bindEstimate = () => {
    const slider = qArea.querySelector('.est-slider');
    const input = qArea.querySelector('.est-input');
    if (!slider) return;
    let lastHaptic = 0;
    slider.addEventListener('input', () => {
      vm.setEstimate(slider.value);
      const now = performance.now();
      if (now - lastHaptic > 70) { haptics.selection(); lastHaptic = now; }
    });
    const commitInput = () => {
      const n = Number(input.value.replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, ''));
      if (!Number.isNaN(n) && input.value.trim() !== '') vm.setEstimate(n);
      input.value = estimateDisplay(vm.question, vm.estimate);
      input.style.width = `${input.value.length + 1}ch`;
    };
    input.addEventListener('input', () => { input.style.width = `${Math.max(2, input.value.length + 1)}ch`; });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('change', commitInput);
    input.addEventListener('blur', commitInput);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { input.blur(); } });
  };

  const updateTimer = (newSecond) => {
    if (!timerEl) return;
    const u = vm.urgency;
    timerEl.dataset.urgency = u;
    timerEl.querySelector('.t-fg').setAttribute('stroke-dashoffset', String(RING * (1 - vm.fraction)));
    timerEl.querySelector('.t-num').textContent = String(Math.max(0, vm.secondsLeft));
    if (vm.phase !== 'question') return;
    if (u === 'critical') {
      setMood(mascotHost, Mood.NERVOUS);
      bubble.textContent = vm.secondsLeft <= 3 ? `Schnell!! ${vm.secondsLeft}…` : 'Die Zeit wird knapp! 😰';
      if (newSecond) haptics.impact('light');
    } else if (u === 'warning') {
      setMood(mascotHost, Mood.THINKING);
    }
  };

  const unsub = vm.subscribe((type, payload) => {
    switch (type) {
      case 'question':
        qArea.innerHTML = questionHTML(vm);
        bindEstimate();
        updateDots();
        setMood(mascotHost, Mood.THINKING);
        bubble.textContent = vm.index === vm.total - 1
          ? 'Letzte Frage! 🏁'
          : `Frage ${vm.index + 1} von ${vm.total} · ${THINK_LINES[vm.index % THINK_LINES.length]}`;
        if (timerEl) updateTimer(false);
        break;
      case 'timer':
        updateTimer(payload?.newSecond);
        break;
      case 'estimate':
        syncEstimate();
        break;
      case 'locked': {
        const q = vm.question;
        if (payload?.timedOut) {
          haptics.notify('warning');
          setMood(mascotHost, Mood.SAD);
          bubble.textContent = q.type === QuestionType.ESTIMATE && vm.touched ? '⏰ Zeit um – dein Wert zählt!' : '⏰ Zeit abgelaufen!';
          qArea.classList.add('timed-out');
        } else {
          haptics.impact('medium');
          setMood(mascotHost, Mood.HAPPY);
          bubble.textContent = LOCK_LINES[Math.floor(Math.random() * LOCK_LINES.length)];
        }
        if (q.type === QuestionType.MULTIPLE_CHOICE) {
          qArea.querySelectorAll('.option').forEach((o) => {
            o.disabled = true;
            o.classList.toggle('locked', Number(o.dataset.i) === vm.selected);
            o.classList.toggle('dim', Number(o.dataset.i) !== vm.selected);
          });
        } else {
          qArea.querySelectorAll('button, input').forEach((b) => { b.disabled = true; });
          const btn = qArea.querySelector('[data-action="submit-estimate"]');
          if (btn) btn.textContent = payload?.timedOut ? '⏰ Zeit abgelaufen' : '🔒 Eingeloggt';
          qArea.querySelector('.estimate')?.classList.add('locked');
        }
        setTimeout(() => qArea.classList.remove('timed-out'), 1300);
        break;
      }
      case 'submitting':
        updateDots();
        qArea.innerHTML = `<div class="card center pop-in"><div class="spinner"></div><p>Antworten werden versiegelt… 🔐</p></div>`;
        setMood(mascotHost, Mood.CELEBRATE);
        bubble.textContent = 'Geschafft! 🎉';
        break;
      case 'finished':
        haptics.notify('success');
        onFinished();
        break;
    }
  });

  const off = onAction(el, {
    pick: (t) => vm.selectOption(Number(t.dataset.i)),
    inc: () => vm.nudgeEstimate(1),
    dec: () => vm.nudgeEstimate(-1),
    'submit-estimate': () => vm.submitEstimate(),
    exit: async () => {
      const ok = await confirmSheet({
        title: 'Duell pausieren?',
        text: exitText ?? 'Deine bisherigen Antworten bleiben gespeichert. Die aktuelle Frage startet beim Fortsetzen neu.',
        ok: 'Pausieren', cancel: 'Weiterspielen',
      });
      if (ok) onExit();
    },
  });

  vm.start();
  return () => { unsub(); off(); vm.dispose(); };
}
