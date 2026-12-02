/**
 * Merkt sich alle Fragen, die auf diesem Gerät schon gespielt wurden.
 * Neue Spiele ziehen zuerst ungesehene Fragen. Erst wenn alle Fragen
 * einer Auswahl (z. B. einer Kategorie) durch sind, beginnt ein neuer Durchlauf.
 */
import { accounts } from './accounts.js';

const key = () => accounts.storageKey('kuizzler.seenQuestions');

function load() {
  try { return new Set(JSON.parse(localStorage.getItem(key()) || '[]')); } catch { return new Set(); }
}

function save(set) {
  try { localStorage.setItem(key(), JSON.stringify([...set])); } catch { /* Speicher voll – egal */ }
}

export const questionHistory = {
  seen: load,
  markSeen(ids) {
    const s = load();
    ids.forEach((id) => s.add(id));
    save(s);
  },
  /** Neuer Durchlauf für diese Fragen (alle wieder „ungesehen“) */
  forget(ids) {
    const s = load();
    ids.forEach((id) => s.delete(id));
    save(s);
  },
  count: () => load().size,
  reset: () => localStorage.removeItem(key()),
};
