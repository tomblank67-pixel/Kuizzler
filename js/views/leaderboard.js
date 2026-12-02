import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { LeaderboardViewModel } from '../viewmodels/statsViewModel.js';
import { avatar, topbar } from '../ui/components.js';
import { esc, fmt, pct, onAction } from '../core/dom.js';

const SCOPES = [['global', '🌍 Global'], ['friends', '👫 Freunde'], ['week', '📅 Woche']];
const METRICS = [['points', 'Punkte'], ['winRate', 'Siegquote'], ['estimate', '🎯 Schätz-Meister']];

const formatValue = (metric, v) => (metric === 'points' ? fmt(v) : pct(v));
const medal = (rank) => ({ 1: '🥇', 2: '🥈', 3: '🥉' }[rank] ?? rank);

function podium(entries, metric) {
  const top = entries.slice(0, 3);
  if (top.length < 3) return '';
  const order = [top[1], top[0], top[2]];
  return `
    <div class="podium">
      ${order.map((e) => `
        <div class="pod pod-${e.rank} ${e.isMe ? 'me' : ''}">
          ${avatar(e, e.rank === 1 ? 58 : 48)}
          <b>${esc(e.isMe ? 'Du' : e.name)}</b>
          <small>${formatValue(metric, e.value)}</small>
          <div class="pod-block">${medal(e.rank)}</div>
        </div>`).join('')}
    </div>`;
}

function listHTML(vm) {
  const rest = vm.entries.slice(3);
  return `
    ${podium(vm.entries, vm.metric)}
    <div class="list lb-list">
      ${rest.map((e) => `
        <div class="lb-row ${e.isMe ? 'me' : ''}">
          <span class="lb-rank">${e.rank}</span>
          ${avatar(e, 38)}
          <span class="lb-name"><b>${esc(e.isMe ? (e.name === 'Du' ? 'Du' : `${e.name} (Du)`) : e.name)}</b><small>${e.duels} Duelle</small></span>
          <span class="lb-value">${formatValue(vm.metric, e.value)}</span>
        </div>`).join('')}
    </div>
    ${vm.me ? `<div class="lb-me card">Dein Platz: <b>#${vm.me.rank}</b> · ${formatValue(vm.metric, vm.me.value)}</div>` : ''}`;
}

export async function LeaderboardView(el) {
  const vm = new LeaderboardViewModel(backend);
  el.innerHTML = `
    ${topbar({ title: 'Ranglisten' })}
    <div class="segmented" data-scope>${SCOPES.map(([k, l]) => `<button data-action="scope" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="chips center" data-metric>${METRICS.map(([k, l]) => `<button class="chip" data-action="metric" data-k="${k}">${l}</button>`).join('')}</div>
    <div data-list><div class="spinner"></div></div>
  `;
  const sync = () => {
    el.querySelectorAll('[data-scope] button').forEach((b) => b.classList.toggle('active', b.dataset.k === vm.scope));
    el.querySelectorAll('[data-metric] button').forEach((b) => b.classList.toggle('active', b.dataset.k === vm.metric));
    el.querySelector('[data-list]').innerHTML = listHTML(vm);
  };
  const unsub = vm.subscribe(sync);
  await vm.load();
  const off = onAction(el, {
    scope: (t) => { haptics.selection(); vm.setScope(t.dataset.k); },
    metric: (t) => { haptics.selection(); vm.setMetric(t.dataset.k); },
  });
  return () => { unsub(); off(); };
}
