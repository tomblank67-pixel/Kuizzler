import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { StatsViewModel } from '../viewmodels/statsViewModel.js';
import { mascot, Mood } from '../ui/mascot.js';
import { avatar, topbar } from '../ui/components.js';
import { esc, fmt, pct, relTime, onAction } from '../core/dom.js';
import { navigate } from '../core/router.js';

const OUTCOME = { win: { t: 'S', cls: 'won', word: 'Sieg' }, loss: { t: 'N', cls: 'lost', word: 'Niederlage' }, draw: { t: 'U', cls: 'draw', word: 'Remis' } };

function streakText(r) {
  if (!r.streak || r.streak.count < 2) return '';
  const { type, count } = r.streak;
  if (type === 'win') return `🔥 ${count}er-Siegesserie`;
  if (type === 'loss') return `🥶 ${count} Niederlage${count > 1 ? 'n' : ''} in Folge`;
  return `🤝 ${count}× Remis in Folge`;
}

function recordCard(r) {
  const total = r.duels || 1;
  const w = (r.wins / total) * 100, d = (r.draws / total) * 100;
  const last = r.lastMatch;
  return `
    <button class="h2h-card card" data-action="detail" data-id="${r.opponent.id}">
      <div class="h2h-head">
        ${avatar(r.opponent, 46)}
        <div class="h2h-title"><b>${esc(r.opponent.name)}</b><small>${esc(StatsViewModel.summary(r))}</small></div>
        <div class="h2h-score"><span class="w">${r.wins}</span>:<span class="l">${r.losses}</span></div>
      </div>
      <div class="ratio-bar"><i class="w" style="width:${w}%"></i><i class="d" style="width:${d}%"></i></div>
      <div class="h2h-facts">
        <span>Letztes Duell: <b class="${OUTCOME[last.outcome].cls}">${OUTCOME[last.outcome].word} ${fmt(last.myPoints)}:${fmt(last.oppPoints)}</b> · ${relTime(last.date)}</span>
        <span>Ø Punkte: <b>${fmt(r.avgMyPoints)}</b> vs ${fmt(r.avgOppPoints)}</span>
        ${streakText(r) ? `<span>${streakText(r)}</span>` : ''}
      </div>
    </button>`;
}

export async function StatsView(el) {
  const vm = new StatsViewModel(backend);
  await vm.load();
  const s = vm.stats;
  const mood = s.winRate >= 0.5 ? Mood.HAPPY : Mood.THINKING;
  const line = s.duels === 0 ? 'Noch keine Duelle – leg los!' :
    s.currentStreak >= 2 ? `${s.currentStreak} Siege in Folge! Weiter so! 🔥` :
    s.winRate >= 0.5 ? `Siegquote ${pct(s.winRate)} – stark!` : 'Da geht noch was – ich glaub an dich!';

  el.innerHTML = `
    ${topbar({ title: 'Statistiken & Bilanz' })}
    <div class="setup-hero">${mascot(mood, { size: 90 })}<div class="bubble left">${line}</div></div>

    <div class="stat-grid">
      <div class="stat card"><b>${s.duels}</b><small>Duelle</small></div>
      <div class="stat card"><b class="won">${s.wins}</b><small>Siege</small></div>
      <div class="stat card"><b class="lost">${s.losses}</b><small>Niederlagen</small></div>
      <div class="stat card"><b>${pct(s.winRate)}</b><small>Siegquote</small></div>
      <div class="stat card"><b>${fmt(s.avgPoints)}</b><small>Ø Punkte</small></div>
      <div class="stat card"><b>${fmt(s.bestScore)}</b><small>Bestwert</small></div>
      <div class="stat card"><b>${pct(s.hitRate)}</b><small>Trefferquote</small></div>
      <div class="stat card"><b>${pct(s.estimateAccuracy)}</b><small>Schätz-Genauigkeit</small></div>
      <div class="stat card"><b>${s.bestStreak}</b><small>Beste Serie</small></div>
    </div>

    <h3 class="section-title">Gegner-Bilanz (Head-to-Head)</h3>
    <div class="list">
      ${vm.records.length ? vm.records.map(recordCard).join('') : '<div class="card center muted">Noch keine ausgewerteten Duelle.</div>'}
    </div>
  `;

  return onAction(el, {
    detail: (t) => { haptics.selection(); navigate(`/stats/${t.dataset.id}`); },
  });
}

export async function HeadToHeadDetailView(el, oppId) {
  const vm = new StatsViewModel(backend);
  await vm.load();
  const r = vm.record(oppId);
  if (!r) { navigate('/stats', true); return; }
  const lead = r.wins > r.losses ? Mood.CELEBRATE : r.wins < r.losses ? Mood.SAD : Mood.WOW;
  el.innerHTML = `
    ${topbar({ title: `Du vs. ${esc(r.opponent.name)}`, back: '#/stats' })}
    <div class="h2h-hero card">
      <div class="h2h-side">${avatar(vm.profile, 56)}<b>Du</b></div>
      <div class="h2h-big"><span class="w">${r.wins}</span><span class="sep">:</span><span class="l">${r.losses}</span>${r.draws ? `<small>${r.draws} Remis</small>` : ''}</div>
      <div class="h2h-side">${avatar(r.opponent, 56)}<b>${esc(r.opponent.name)}</b></div>
    </div>
    <div class="setup-hero">${mascot(lead, { size: 80 })}<div class="bubble left">${esc(StatsViewModel.summary(r))}${streakText(r) ? `<br>${streakText(r)}` : ''}</div></div>
    <div class="stat-grid three">
      <div class="stat card"><b>${r.duels}</b><small>Duelle</small></div>
      <div class="stat card"><b>${fmt(r.avgMyPoints)}</b><small>Dein Ø</small></div>
      <div class="stat card"><b>${fmt(r.avgOppPoints)}</b><small>Ø ${esc(r.opponent.name)}</small></div>
    </div>
    <h3 class="section-title">Alle Duelle</h3>
    <div class="list">
      ${r.matches.map((m) => `
        <a class="match-row ${OUTCOME[m.outcome].cls}" href="#/reveal/${m.matchId}">
          <span class="result-pill ${OUTCOME[m.outcome].cls}">${OUTCOME[m.outcome].t}</span>
          <span class="match-info"><b>${fmt(m.myPoints)} : ${fmt(m.oppPoints)}</b><small>${OUTCOME[m.outcome].word} · ${relTime(m.date)}</small></span>
          <span class="match-meta">Ansehen<span class="chev">›</span></span>
        </a>`).join('')}
    </div>
    <button class="btn-duel compact" data-action="challenge"><span class="btn-duel-icon">⚔️</span><span class="btn-duel-text">${esc(r.opponent.name)} herausfordern</span></button>
  `;
  return onAction(el, {
    challenge: async (t) => {
      t.disabled = true;
      haptics.impact('heavy');
      const settings = await backend.getSettings();
      const m = await backend.createMatch({ opponentId: oppId, timeMode: settings.timeMode, categories: settings.categories ?? [] });
      navigate(`/play/${m.id}`);
    },
  });
}
