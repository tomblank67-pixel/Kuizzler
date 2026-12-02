const KEY = 'kuizzler.v1';

export const defaultState = () => ({
  version: 1,
  profile: { id: 'me', name: 'Du', avatar: '🕹️', color: '#6c4cff' },
  settings: { timeMode: { kind: 'timed', seconds: 20 }, categories: [], haptics: true, installHintDismissed: false },
  matches: [],
  /** Party-Modus (Pass & Play) – mehrere Spieler an einem Gerät */
  parties: [],
  seeded: false,
});

export const storage = {
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const def = defaultState();
      return { ...def, ...parsed, profile: { ...def.profile, ...parsed.profile }, settings: { ...def.settings, ...parsed.settings } };
    } catch {
      return defaultState();
    }
  },
  save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Speichern fehlgeschlagen', e);
    }
  },
  clear() {
    localStorage.removeItem(KEY);
  },
};
