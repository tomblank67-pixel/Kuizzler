import { accounts } from './accounts.js';
import { defaultProgress } from './progression.js';

/** Jedes Konto hat seinen eigenen Speicherbereich (kuizzler.v1.acc.<id>). */
const key = () => accounts.storageKey('kuizzler.v1');

export const defaultState = () => ({
  version: 2,
  profile: { id: 'me', name: 'Du', avatar: '🕹️', color: '#6c4cff' },
  settings: { timeMode: { kind: 'timed', seconds: 20 }, categories: [], haptics: true, installHintDismissed: false },
  matches: [],
  /** Party-Modus (Pass & Play) – mehrere Spieler an einem Gerät */
  parties: [],
  /** Gehirnpunkte, Streaks, Tagesquiz, Missionen, Bilanz gegen echte Mitspieler */
  progress: defaultProgress(),
  /** Freunde: Freundescode → { status: 'friend' | 'outgoing' | 'incoming', card, … } */
  friends: {},
  seeded: false,
});

export const storage = {
  load() {
    try {
      const raw = localStorage.getItem(key());
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const def = defaultState();
      return {
        ...def,
        ...parsed,
        profile: { ...def.profile, ...parsed.profile },
        settings: { ...def.settings, ...parsed.settings },
        progress: { ...def.progress, ...parsed.progress },
        friends: parsed.friends ?? {},
      };
    } catch {
      return defaultState();
    }
  },
  save(state) {
    try {
      localStorage.setItem(key(), JSON.stringify(state));
    } catch (e) {
      console.warn('Speichern fehlgeschlagen', e);
    }
  },
  clear() {
    localStorage.removeItem(key());
  },
};
