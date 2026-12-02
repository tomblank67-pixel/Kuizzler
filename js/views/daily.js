/**
 * Tagesquiz: jeden Tag 10 neue Zufallsfragen – für alle gleich.
 */
import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { DuelPlayViewModel } from '../viewmodels/duelPlayViewModel.js';
import { DAILY_TIME_MODE } from '../services/daily.js';
import { prettyDate, dateKey } from '../services/progression.js';
import { mountPlay } from './play.js';
import { mascot, Mood } from '../ui/mascot.js';
import { avatar, topbar, confetti } from '../ui/components.js';
import { esc, fmt, fmtValue, onAction, toast } from '../core/dom.js';
import { QuestionType } from '../models/models.js';

function countdownToMidnight() {
  const now = new Date();
  const mid = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const ms = mid - now;
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return `${h} Std. ${m} Min.`;
}

async function friendsToday() {
  const today = dateKey();
  return (await backend.getFriends())
    .filter((f) => f.status === 'friend' && f.card?.daily?.date === today)
    .map((f) => ({ ...f, daily: f.card.daily }));
}

function answerText(q, a) {
  if (a.value === null || a.value === undefined) return a.timedOut ? '⏰ keine Antwort' : '—';
  return q.type === QuestionType.MULTIPLE_CHOICE ? esc(q.options[a.value]) : esc(fmtValue(q, a.value));
}

export async function DailyView(el) {
  const key = dateKey();
  let cleanupPlay = null;

  const renderResult = async (d, justPlayed = false) => {
    cleanupPlay?.(); cleanupPlay = null;
    const res = d.played;
    const me = await backend.getProfile();
    const friends = await friendsToday();
    const board = [{ ...me, daily: { score: res.score, row: res.row }, isMe: true }, ...friends].sort((a, b) => b.daily.score - a.daily.score);
    const mood = res.score >= 700 ? Mood.CELEBRATE : res.score >= 400 ? Mood.HAPPY : Mood.THINKING;
    el.innerHTML = `
      ${topbar({ title: 'Tagesquiz' })}
      <div class="card daily-result pop-in">
        <small>${esc(prettyDate(key))}</small>
        <div class="daily-score">${fmt(res.score)}<span>/ 1.000</span></div>
        <div class="daily-row">${res.row}</div>
        <p><b>${res.correct}/${res.total}</b> Treffer · <b>+${fmt(res.bp ?? 0)} 🧠</b> verdient</p>
        <p class="muted small">📅 Tagesquiz-Streak: <b>${d.streak}</b> ${d.streak === 1 ? 'Tag' : 'Tage'} · Nächstes Quiz in ${countdownToMidnight()}</p>
        <button class="btn-primary" data-action="share">📤 Ergebnis teilen</button>
      </div>
      <div class="setup-hero">${mascot(mood, { size: 80 })}<div class="bubble left">${res.score >= 700 ? 'Wahnsinn! Das war richtig stark! 🤯' : res.score >= 400 ? 'Solide Runde! Morgen geht noch mehr 💪' : 'Morgen gibt es neue Fragen – dranbleiben! 🧠'}</div></div>

      <h3 class="section-title">Freunde heute</h3>
      <div class="list">
        ${board.map((p, i) => `
          <div class="lb-row ${p.isMe ? 'me' : ''}">
            <span class="lb-rank">${['🥇', '🥈', '🥉'][i] ?? i + 1}</span>
            ${avatar(p, 36)}
            <span class="lb-name"><b>${esc(p.isMe ? 'Du' : p.name)}</b><small>${p.daily.row ?? ''}</small></span>
            <span class="lb-value">${fmt(p.daily.score)}</span>
          </div>`).join('')}
        ${friends.length ? '' : '<div class="card center muted small">Noch keine Freunde mit Ergebnis heute. Teile dein Ergebnis! 📤</div>'}
      </div>

      <h3 class="section-title">Auflösung</h3>
      <div class="list">
        ${d.questions.map((q, i) => {
          const a = res.answers.find((x) => x.questionId === q.id);
          return `
          <div class="card daily-q ${a.correct ? 'ok' : a.points > 0 ? 'meh' : 'bad'}">
            <small>${i + 1}. ${esc(q.category)}</small>
            <b>${esc(q.text)}</b>
            <span>✅ ${q.type === QuestionType.MULTIPLE_CHOICE ? esc(q.options[q.correctIndex]) : esc(fmtValue(q, q.answer))}</span>
            <span>Du: ${answerText(q, a)} · <b>+${a.points}</b></span>
            ${q.fact ? `<em>💡 ${esc(q.fact)}</em>` : ''}
          </div>`;
        }).join('')}
      </div>
      <a class="btn-secondary block" href="#/">Zum Start</a>`;
    if (justPlayed) { if (res.score >= 500) confetti(); haptics.notify('success'); }
  };

  const startPlay = async (d) => {
    const adapter = {
      getMatch: async () => ({
        questions: d.questions,
        timeMode: DAILY_TIME_MODE,
        myFinished: false,
        myProgress: d.progress ?? [],
        players: { me: await backend.getProfile(), opponent: { name: 'Tagesquiz', avatar: '📅', color: '#f59e0b' } },
      }),
      saveProgress: (_, answers) => backend.saveDailyProgress(key, answers),
      submitAnswers: async (_, answers) => { finalD = await backend.submitDaily(key, answers); },
    };
    let finalD = null;
    const vm = new DuelPlayViewModel(adapter, `daily-${key}`);
    await vm.load();
    cleanupPlay = mountPlay(el, vm, {
      vsHTML: '<span class="daily-pill">📅 Tagesquiz</span>',
      exitText: 'Deine Antworten bleiben gespeichert – die aktuelle Frage startet beim Fortsetzen neu.',
      onFinished: async () => { await renderResult(finalD ?? await backend.getDaily(key), true); window.scrollTo(0, 0); },
    });
  };

  const d = await backend.getDaily(key);
  if (d.played) {
    await renderResult(d);
  } else {
    const friends = await friendsToday();
    el.innerHTML = `
      ${topbar({ title: 'Tagesquiz' })}
      <div class="card daily-intro center pop-in">
        ${mascot(Mood.HAPPY, { size: 110 })}
        <small>${esc(prettyDate(key))}</small>
        <h2>10 Fragen · für alle gleich</h2>
        <p class="muted">Heute bekommt jeder dieselben Zufallsfragen aus allen Kategorien. Nur <b>ein Versuch</b> pro Tag – 20 Sekunden pro Frage.</p>
        <div class="daily-rewards">
          <span>🧠 Punkte ÷ 5</span><span>💯 +100 bei 10/10</span><span>🔥 Streak-Bonus</span>
        </div>
        <p class="small">📅 Aktuelle Serie: <b>${d.streak}</b> ${d.streak === 1 ? 'Tag' : 'Tage'}${d.streak ? '' : ' – starte heute eine neue!'}</p>
        ${friends.length ? `<p class="small">👀 ${friends.map((f) => esc(f.name)).join(', ')} ${friends.length === 1 ? 'hat' : 'haben'} heute schon gespielt</p>` : ''}
        <button class="btn-duel compact daily" data-action="go"><span class="btn-duel-icon">▶️</span><span class="btn-duel-text">${d.progress?.length ? `Weiterspielen (${d.progress.length}/10)` : 'Quiz starten'}</span></button>
      </div>`;
  }

  const off = onAction(el, {
    go: () => { haptics.impact('heavy'); startPlay(d); },
    share: async () => {
      const r = (await backend.getDaily(key)).played;
      const text = `Kuizzler Tagesquiz ${key.split('-').reverse().join('.')}\n🧠 ${r.score}/1000 · ${r.correct}/10\n${r.row}`;
      try {
        if (navigator.share) await navigator.share({ title: 'Kuizzler Tagesquiz', text: `${text}\n${location.href.split('#')[0]}#/daily` });
        else { await navigator.clipboard.writeText(text); toast('Ergebnis kopiert 📋'); }
      } catch { /* abgebrochen */ }
    },
  });
  return () => { off(); cleanupPlay?.(); };
}
