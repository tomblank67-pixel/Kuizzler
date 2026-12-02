import { backend } from '../services/backend.js';
import { haptics } from '../services/haptics.js';
import { PLAYER_AVATARS } from '../data/players.js';
import { topbar, bindTimePicker, confirmSheet } from '../ui/components.js';
import { esc, onAction, toast } from '../core/dom.js';
import { navigate } from '../core/router.js';

export async function SettingsView(el) {
  const [profile, settings] = await Promise.all([backend.getProfile(), backend.getSettings()]);

  el.innerHTML = `
    ${topbar({ title: 'Einstellungen' })}

    <h3 class="section-title">Profil</h3>
    <div class="card">
      <label class="field"><span>Dein Name</span>
        <input type="text" maxlength="16" value="${esc(profile.name)}" data-name autocomplete="nickname">
      </label>
      <div class="avatar-picker">
        ${PLAYER_AVATARS.map((a) => `<button class="av-opt ${a === profile.avatar ? 'active' : ''}" data-action="avatar" data-a="${a}">${a}</button>`).join('')}
      </div>
    </div>

    <h3 class="section-title">Standard-Zeitmodus</h3>
    <div class="card" data-picker></div>

    <h3 class="section-title">Feedback</h3>
    <div class="card">
      <label class="toggle-row"><span>📳 Haptisches Feedback</span>
        <input type="checkbox" data-haptics ${settings.haptics ? 'checked' : ''}><i class="toggle"></i>
      </label>
    </div>

    <h3 class="section-title">Daten</h3>
    <div class="card">
      <p class="muted small">Alle Daten werden nur auf diesem Gerät gespeichert. Gegner sind simulierte Bots (Demo-Modus).</p>
      <button class="btn-danger block" data-action="reset">Alles zurücksetzen</button>
    </div>
    <p class="footer-note">Kuizzler · Version 1.0</p>
  `;

  const nameInput = el.querySelector('[data-name]');
  nameInput.addEventListener('change', async () => {
    const name = nameInput.value.trim().slice(0, 16) || 'Du';
    await backend.updateProfile({ name });
    toast('Name gespeichert ✓');
  });

  bindTimePicker(el.querySelector('[data-picker]'), settings.timeMode, (tm) => backend.updateSettings({ timeMode: tm }));

  el.querySelector('[data-haptics]').addEventListener('change', async (e) => {
    haptics.setEnabled(e.target.checked);
    await backend.updateSettings({ haptics: e.target.checked });
    haptics.impact('medium');
  });

  return onAction(el, {
    avatar: async (t) => {
      el.querySelectorAll('.av-opt').forEach((b) => b.classList.toggle('active', b === t));
      haptics.selection();
      await backend.updateProfile({ avatar: t.dataset.a });
    },
    reset: async () => {
      const ok = await confirmSheet({
        title: 'Wirklich zurücksetzen?',
        text: 'Alle Duelle, Statistiken und Einstellungen werden gelöscht und neue Demo-Daten erzeugt.',
        ok: 'Zurücksetzen', danger: true,
      });
      if (!ok) return;
      await backend.resetAll();
      haptics.notify('warning');
      toast('Zurückgesetzt');
      navigate('/');
    },
  });
}
