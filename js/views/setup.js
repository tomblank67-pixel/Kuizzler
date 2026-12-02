import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { mascot, Mood } from '../ui/mascot.js';
import { avatar, topbar, bindTimePicker, bindCategoryPicker } from '../ui/components.js';
import { esc, onAction, toast } from '../core/dom.js';
import { navigate } from '../core/router.js';

export async function DuelSetupView(el) {
  const [opponents, settings, records] = await Promise.all([
    backend.listOpponents(),
    backend.getSettings(),
    backend.getHeadToHeadRecords(),
  ]);
  let selected = 'random';
  let timeMode = settings.timeMode;
  let categories = settings.categories ?? [];
  const rec = (id) => records.find((r) => r.opponent.id === id);

  const oppCard = (o) => {
    const r = rec(o.id);
    return `
      <button class="opp-card" data-action="select" data-id="${o.id}">
        ${avatar(o, 46)}
        <span class="opp-info"><b>${esc(o.name)} ${o.isFriend ? '<em class="badge">Freund</em>' : ''}</b><small>${esc(o.tagline)}</small></span>
        ${r ? `<span class="opp-record"><b>${r.wins}–${r.losses}</b><small>Bilanz</small></span>` : '<span class="opp-record new"><small>Neu</small></span>'}
      </button>`;
  };

  el.innerHTML = `
    ${topbar({ title: 'Neues Duell' })}
    <div class="setup-hero">
      ${mascot(Mood.HAPPY, { size: 96 })}
      <div class="bubble left">Wen forderst du heraus? Die Punkte bleiben geheim, bis ihr beide fertig seid! 🤫</div>
    </div>

    <h3 class="section-title">Gegner</h3>
    <div class="list opp-list">
      <button class="opp-card random" data-action="select" data-id="random">
        <span class="avatar" style="--av:#ffd23f;--s:46px">🎲</span>
        <span class="opp-info"><b>Zufälliger Gegner</b><small>Lass dich überraschen</small></span>
      </button>
      ${opponents.map(oppCard).join('')}
    </div>

    <h3 class="section-title">Kategorien</h3>
    <div class="card" data-cats></div>

    <h3 class="section-title">Zeit-Modus</h3>
    <div class="card" data-picker></div>

    <div class="sticky-cta">
      <button class="btn-duel compact" data-action="start"><span class="btn-duel-icon">⚔️</span><span class="btn-duel-text">Duell starten</span></button>
    </div>
  `;

  const markSelected = () => {
    el.querySelectorAll('.opp-card').forEach((c) => c.classList.toggle('selected', c.dataset.id === selected));
  };
  markSelected();
  bindTimePicker(el.querySelector('[data-picker]'), timeMode, (tm) => { timeMode = tm; });
  bindCategoryPicker(el.querySelector('[data-cats]'), categories, (c) => { categories = c; });

  const off = onAction(el, {
    select: (t) => { selected = t.dataset.id; haptics.selection(); markSelected(); },
    start: async (t) => {
      t.disabled = true;
      haptics.impact('heavy');
      try {
        await backend.updateSettings({ timeMode, categories });
        const match = await backend.createMatch({ opponentId: selected, timeMode, categories });
        navigate(`/play/${match.id}`, true);
      } catch (e) {
        console.error(e);
        toast('Duell konnte nicht gestartet werden');
        t.disabled = false;
      }
    },
  });
  return off;
}
