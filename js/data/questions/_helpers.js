/**
 * Kompakte Schreibweise für den Fragenkatalog.
 * M(...) = Multiple Choice, E(...) = Schätzfrage.
 * IDs werden pro Kategorie automatisch vergeben (nur ANHÄNGEN, nie umsortieren,
 * damit die „schon gesehen“-Liste der Spieler stimmt).
 */
export const M = (text, correct, wrong, fact = '') => ({ type: 'multipleChoice', text, correct, wrong, fact });

export const E = (text, answer, unit, min, max, step, tolerance, fact = '', isYear = false) =>
  ({ type: 'estimate', text, answer, unit, min, max, step, tolerance, fact, ...(isYear ? { isYear: true } : {}) });

/** Jahreszahl-Schätzfrage */
export const Y = (text, year, min, max, tolerance, fact = '') => E(text, year, '', min, max, 1, tolerance, fact, true);

export const defineCategory = (cat, prefix, list) =>
  list.map((q, i) => ({ ...q, cat, id: `${prefix}${String(i + 1).padStart(3, '0')}` }));
