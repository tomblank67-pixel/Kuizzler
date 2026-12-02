import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { mascot, setMood, Mood } from '../ui/mascot.js';
import { avatar, topbar } from '../ui/components.js';
import { esc, onAction } from '../core/dom.js';
import { navigate } from '../core/router.js';
import { MatchStatus } from '../models/models.js';

export async function WaitView(el, id) {
  let m = await backend.getMatch(id);
  if (!m) { navigate('/', true); return; }
  if (m.status === MatchStatus.IN_PROGRESS) { navigate(`/play/${id}`, true); return; }
  if (m.status === MatchStatus.REVEALED) { navigate(`/reveal/${id}`, true); return; }

  const opp = m.players.opponent;
  el.innerHTML = `
    ${topbar({ title: 'Duell abgeschlossen' })}
    <div class="wait-stage">
      <div class="wait-players">
        <div class="wp">${avatar(m.players.me, 64)}<b>Du</b><span class="status done">✓ Fertig</span></div>
        <div class="wait-vs">VS</div>
        <div class="wp" data-opp>${avatar(opp, 64)}<b>${esc(opp.name)}</b><span class="status" data-opp-status></span></div>
      </div>
      <div class="wait-mascot">${mascot(Mood.THINKING, { size: 150 })}</div>
      <div class="card center" data-msg></div>
    </div>
  `;
  const msg = el.querySelector('[data-msg]');
  const oppStatus = el.querySelector('[data-opp-status]');
  const stage = el.querySelector('.wait-mascot');
  let readyShown = false;

  const render = () => {
    if (m.status === MatchStatus.READY_TO_REVEAL) {
      if (readyShown) return;
      readyShown = true;
      oppStatus.textContent = '✓ Fertig';
      oppStatus.className = 'status done';
      setMood(stage, Mood.CELEBRATE);
      msg.innerHTML = `
        <h2>Beide sind fertig! 🔥</h2>
        <p class="muted">Jetzt wird's spannend: Frage für Frage siehst du, wer vorne liegt.</p>
        <button class="btn-duel compact pulse" data-action="reveal"><span class="btn-duel-icon">📊</span><span class="btn-duel-text">Zur Auswertung</span></button>`;
      haptics.notify('success');
    } else {
      oppStatus.innerHTML = 'spielt<span class="dots"><i>.</i><i>.</i><i>.</i></span>';
      oppStatus.className = 'status playing';
      const eta = m.demoOpponentEtaMs != null ? Math.ceil(m.demoOpponentEtaMs / 1000) : null;
      msg.innerHTML = `
        <h2>Deine Antworten sind versiegelt 🔐</h2>
        <p class="muted">Deine Punkte bleiben geheim, bis auch ${esc(opp.name)} fertig ist.</p>
        ${eta != null ? `<p class="demo-note">Demo: ${esc(opp.name)} ist in ca. <b>${eta}s</b> fertig</p>` : ''}
        <a class="btn-secondary" href="#/">Zurück zum Start</a>`;
    }
  };
  render();

  const poll = setInterval(async () => {
    m = await backend.getMatch(id);
    if (m) render();
    if (m?.status === MatchStatus.READY_TO_REVEAL) clearInterval(poll);
  }, 1000);

  const off = onAction(el, {
    reveal: () => { haptics.impact('heavy'); navigate(`/reveal/${id}`, true); },
  });
  return () => { clearInterval(poll); off(); };
}
