/**
 * Kuizzler – Datenmodelle
 * ------------------------------------------------------------
 * Reine Datenstrukturen + kleine Fabrikfunktionen, ohne UI-Logik.
 * Die Strukturen sind so gebaut, dass sie 1:1 als JSON zu einem
 * echten Backend (z. B. REST / Supabase / Firebase) gesendet werden können.
 */

/** @typedef {'multipleChoice' | 'estimate'} QuestionTypeValue */
export const QuestionType = Object.freeze({
  MULTIPLE_CHOICE: 'multipleChoice',
  ESTIMATE: 'estimate',
});

/**
 * @typedef {Object} Question
 * @property {string} id
 * @property {QuestionTypeValue} type
 * @property {string} category
 * @property {string} text
 * @property {string} [fact]           Kurze Erklärung, die beim Reveal gezeigt wird
 * // Multiple Choice
 * @property {string[]} [options]
 * @property {number} [correctIndex]
 * // Schätzfrage
 * @property {number} [answer]
 * @property {string} [unit]
 * @property {number} [min]
 * @property {number} [max]
 * @property {number} [step]
 * @property {number} [tolerance]      Abweichung, ab der es 0 Punkte gibt
 * @property {boolean} [isYear]        Jahreszahl → ohne Tausenderpunkt formatieren
 */
export function createQuestion(raw) {
  if (!raw.id || !raw.type || !raw.text) throw new Error('Ungültige Frage: ' + JSON.stringify(raw));
  if (raw.type === QuestionType.MULTIPLE_CHOICE) {
    if (!Array.isArray(raw.options) || raw.options.length < 2) throw new Error('MC-Frage ohne Optionen: ' + raw.id);
  }
  if (raw.type === QuestionType.ESTIMATE) {
    for (const k of ['answer', 'min', 'max', 'step', 'tolerance']) {
      if (typeof raw[k] !== 'number') throw new Error(`Schätzfrage ${raw.id} ohne ${k}`);
    }
  }
  const { correct, wrong, ...rest } = raw;
  return { ...rest };
}

/**
 * @typedef {{kind:'relaxed'} | {kind:'timed', seconds:number}} TimeModeValue
 */
export const TimeMode = Object.freeze({
  PRESETS: [10, 15, 20, 30, 60],
  MIN_SECONDS: 5,
  MAX_SECONDS: 120,
  relaxed: () => ({ kind: 'relaxed' }),
  timed: (seconds) => ({
    kind: 'timed',
    seconds: Math.round(Math.min(TimeMode.MAX_SECONDS, Math.max(TimeMode.MIN_SECONDS, Number(seconds) || 20))),
  }),
  isTimed: (tm) => tm?.kind === 'timed',
  label: (tm) => (tm?.kind === 'timed' ? `${tm.seconds}s pro Frage` : 'Entspannt'),
  shortLabel: (tm) => (tm?.kind === 'timed' ? `${tm.seconds}s` : 'Entspannt'),
  normalize: (tm) => (tm?.kind === 'timed' ? TimeMode.timed(tm.seconds) : TimeMode.relaxed()),
});

export const MatchStatus = Object.freeze({
  /** Lokaler Spieler spielt noch */
  IN_PROGRESS: 'in_progress',
  /** Lokaler Spieler fertig, Gegner noch nicht */
  WAITING_FOR_OPPONENT: 'waiting_for_opponent',
  /** Beide fertig → Spannungs-Auswertung möglich */
  READY_TO_REVEAL: 'ready_to_reveal',
  /** Auswertung angeschaut → zählt für Statistiken */
  REVEALED: 'revealed',
});

/**
 * @typedef {Object} MatchPlayer
 * @property {string} id
 * @property {string} name
 * @property {string} avatar
 * @property {string} color
 * @property {boolean} isBot
 */

/**
 * @typedef {Object} Answer
 * @property {string} questionId
 * @property {number|null} value     MC: Index der Option, Schätzung: Zahl, null = keine Antwort
 * @property {number} timeMs
 * @property {boolean} timedOut
 * @property {number} [points]       wird serverseitig berechnet
 * @property {boolean} [correct]     „Treffer“ (MC richtig / Schätzung ≥ 70 Punkte)
 */

/**
 * DuelMatch – ein asynchrones Duell zwischen zwei Spielern.
 * answers/finishedAt sind nach Spieler-ID indiziert, damit dieselbe Struktur
 * für Bot-Gegner und echte Multiplayer-Matches funktioniert.
 */
export function createDuelMatch({ id, questions, timeMode, me, opponent, createdAt = Date.now() }) {
  return {
    id,
    createdAt,
    timeMode: TimeMode.normalize(timeMode),
    questions,
    players: { me, opponent },
    playerIds: [me.id, opponent.id],
    /** @type {Record<string, Answer[]|null>} */
    answers: { [me.id]: null, [opponent.id]: null },
    /** Zwischenstand (unbewertet), damit man ein Duell fortsetzen kann */
    progress: { [me.id]: [], [opponent.id]: [] },
    finishedAt: { [me.id]: null, [opponent.id]: null },
    status: MatchStatus.IN_PROGRESS,
    result: null,
  };
}

/**
 * @typedef {Object} PlayerStats
 */
export function createPlayerStats(partial = {}) {
  return {
    duels: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    winRate: 0,
    totalPoints: 0,
    avgPoints: 0,
    bestScore: 0,
    hitRate: 0,
    estimateAccuracy: 0,
    currentStreak: 0,
    bestStreak: 0,
    ...partial,
  };
}

/**
 * HeadToHeadRecord – Bilanz gegen einen bestimmten Gegner.
 */
export function createHeadToHeadRecord(opponent) {
  return {
    opponent,
    duels: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    avgMyPoints: 0,
    avgOppPoints: 0,
    /** @type {{type:'win'|'loss'|'draw', count:number}|null} */
    streak: null,
    /** @type {{matchId:string, date:number, myPoints:number, oppPoints:number, outcome:'win'|'loss'|'draw'}|null} */
    lastMatch: null,
    matches: [],
  };
}

export function outcomeOf(myPoints, oppPoints) {
  if (myPoints > oppPoints) return 'win';
  if (myPoints < oppPoints) return 'loss';
  return 'draw';
}

// ───────────────────────── Party-Modus (Pass & Play) ─────────────────────────
export const PartyStatus = Object.freeze({
  IN_PROGRESS: 'in_progress',
  READY_TO_REVEAL: 'ready_to_reveal',
  REVEALED: 'revealed',
});

export const PARTY_MIN_PLAYERS = 2;
export const PARTY_MAX_PLAYERS = 6;

/**
 * PartyMatch – 2–6 Spieler beantworten nacheinander auf demselben Gerät
 * dieselben 10 Fragen. Antworten sind (wie beim DuelMatch) nach Spieler-ID indiziert.
 */
export function createPartyMatch({ id, questions, timeMode, players, createdAt = Date.now() }) {
  return {
    id,
    kind: 'party',
    createdAt,
    timeMode: TimeMode.normalize(timeMode),
    questions,
    /** @type {MatchPlayer[]} Reihenfolge = Spielreihenfolge */
    players,
    answers: Object.fromEntries(players.map((p) => [p.id, null])),
    progress: Object.fromEntries(players.map((p) => [p.id, []])),
    finishedAt: Object.fromEntries(players.map((p) => [p.id, null])),
    status: PartyStatus.IN_PROGRESS,
  };
}
