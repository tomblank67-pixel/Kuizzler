/**
 * MockDuelBackend – simuliert den Server.
 * ------------------------------------------------------------
 * Alle Methoden sind async und liefern JSON-taugliche Objekte, damit
 * später ein echtes Backend (REST/WebSocket) dieselbe Schnittstelle
 * implementieren kann (siehe backend.js → DuelBackend).
 *
 * Geheimhaltung: Solange nicht beide Spieler fertig sind, liefert
 * getMatch() KEINE Punkte, KEINE Gegner-Antworten und KEINE Lösungen.
 */
import { storage, defaultState } from './storage.js';
import { RAW_QUESTIONS, categoryById } from '../data/questions.js';
import { OPPONENTS, opponentById } from '../data/players.js';
import { createDuelMatch, createPartyMatch, createQuestion, MatchStatus, PartyStatus, QuestionType, TimeMode, PARTY_MIN_PLAYERS, PARTY_MAX_PLAYERS } from '../models/models.js';
import { scoreAnswers } from './scoring.js';
import { questionHistory } from './questionHistory.js';
import { simulateAnswers } from './bot.js';
import { computePlayerStats, computeHeadToHead, computeWeekly, matchTotals } from './stats.js';

export const QUESTIONS_PER_DUEL = 10;
const ME = 'me';
const MY_SKILL_FOR_SEED = 0.64;

const latency = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const clone = (o) => JSON.parse(JSON.stringify(o));
const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`);

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function materialize(raw) {
  const category = categoryById(raw.cat)?.label ?? 'Allgemein';
  if (raw.type === QuestionType.MULTIPLE_CHOICE) {
    const options = shuffle([raw.correct, ...raw.wrong]);
    return createQuestion({ ...raw, category, options, correctIndex: options.indexOf(raw.correct) });
  }
  return createQuestion({ ...raw, category });
}

/**
 * 10 zufällige Fragen: 6–7 Wissensfragen + 3–4 Schätzfragen.
 * Bereits gesehene Fragen (questionHistory) kommen erst dran, wenn alle anderen
 * der gewählten Kategorien durchgespielt sind – dann startet ein neuer Durchlauf.
 * @param {{categories?: string[], n?: number, track?: boolean, avoid?: Set<string>}} opts
 *        categories leer = komplett zufällig · track = als gesehen merken
 */
export function pickQuestions({ categories = [], n = QUESTIONS_PER_DUEL, track = true, avoid = null } = {}) {
  const pool = categories?.length ? RAW_QUESTIONS.filter((q) => categories.includes(q.cat)) : RAW_QUESTIONS;
  let seen = avoid ?? questionHistory.seen();
  const isMc = (q) => q.type === QuestionType.MULTIPLE_CHOICE;
  // Wissens- und Schätzfragen haben getrennte Durchläufe: Ist eine Sorte fast
  // aufgebraucht, wird nur diese wieder „ungesehen“ – die andere läuft weiter.
  const unseen = (pred) => pool.filter((q) => pred(q) && !seen.has(q.id)).length;
  const refresh = (pred) => {
    const ids = pool.filter(pred).map((q) => q.id);
    questionHistory.forget(ids);
    seen = new Set([...seen].filter((id) => !ids.includes(id)));
  };
  if (track && unseen(isMc) < n - 3) refresh(isMc);
  if (track && unseen((q) => !isMc(q)) < 4) refresh((q) => !isMc(q));
  const freshFirst = (list) => {
    const s = shuffle(list);
    return [...s.filter((q) => !seen.has(q.id)), ...s.filter((q) => seen.has(q.id))];
  };
  const mc = freshFirst(pool.filter(isMc));
  const est = freshFirst(pool.filter((q) => !isMc(q)));
  const nEst = Math.min(est.length, 3 + Math.floor(Math.random() * 2));
  const nMc = Math.min(mc.length, n - nEst);
  const extraEst = Math.min(est.length - nEst, n - nEst - nMc); // falls zu wenig Wissensfragen
  const picked = [...mc.slice(0, nMc), ...est.slice(0, nEst + Math.max(0, extraEst))];
  if (track) questionHistory.markSeen(picked.map((q) => q.id));
  return shuffle(picked).map(materialize);
}

const publicPlayer = (p) => ({ id: p.id, name: p.name, avatar: p.avatar, color: p.color, isBot: !!p.isBot });

export class MockDuelBackend {
  constructor() {
    this.state = storage.load();
    if (!this.state.seeded) this.#seed();
  }

  #commit() {
    storage.save(this.state);
  }

  #me() {
    return publicPlayer({ ...this.state.profile, id: ME, isBot: false });
  }

  /** Ein paar vergangene Duelle, damit Bilanz & Ranglisten nicht leer sind. */
  #seed() {
    const plan = ['max', 'max', 'lena', 'jonas', 'max', 'sophie', 'emre', 'lena', 'jonas', 'emre'];
    const day = 24 * 3600 * 1000;
    const recent = new Set();
    plan.forEach((oppId, i) => {
      const opp = opponentById(oppId);
      const questions = pickQuestions({ track: false, avoid: recent });
      questions.forEach((q) => recent.add(q.id));
      const createdAt = Date.now() - (plan.length - i) * 1.7 * day - Math.random() * day;
      const timeMode = TimeMode.timed([15, 20, 30][i % 3]);
      const m = createDuelMatch({ id: uid(), questions, timeMode, me: this.#me(), opponent: publicPlayer(opp), createdAt });
      m.answers[ME] = scoreAnswers(questions, simulateAnswers(questions, MY_SKILL_FOR_SEED, timeMode));
      m.answers[opp.id] = scoreAnswers(questions, simulateAnswers(questions, opp.skill, timeMode));
      m.finishedAt[ME] = createdAt + 5 * 60 * 1000;
      m.finishedAt[opp.id] = createdAt + 3 * 60 * 1000;
      m.status = MatchStatus.REVEALED;
      m.result = this.#result(m);
      m.progress = { [ME]: [], [opp.id]: [] };
      this.state.matches.push(m);
    });
    this.state.seeded = true;
    this.#commit();
  }

  #result(m) {
    const t = matchTotals(m);
    return { totals: t, winnerId: t.me > t.opp ? ME : t.me < t.opp ? m.players.opponent.id : null };
  }

  #find(id) {
    return this.state.matches.find((m) => m.id === id) ?? null;
  }

  /** Bot-Fortschritt + Statusübergänge („Server-Tick“) */
  #tick(m) {
    const oppId = m.players.opponent.id;
    const now = Date.now();
    let changed = false;
    if (!m.finishedAt[oppId] && m.opponentFinishesAt && now >= m.opponentFinishesAt) {
      m.finishedAt[oppId] = m.opponentFinishesAt;
      changed = true;
    }
    if (m.status !== MatchStatus.REVEALED) {
      let next = MatchStatus.IN_PROGRESS;
      if (m.finishedAt[ME] && m.finishedAt[oppId]) next = MatchStatus.READY_TO_REVEAL;
      else if (m.finishedAt[ME]) next = MatchStatus.WAITING_FOR_OPPONENT;
      if (next !== m.status) { m.status = next; changed = true; }
    }
    return changed;
  }

  #tickAll() {
    let changed = false;
    for (const m of this.state.matches) changed = this.#tick(m) || changed;
    if (changed) this.#commit();
  }

  /** Client-Sicht eines Matches – verbirgt alles Geheime bis zum Reveal. */
  #view(m) {
    const v = clone(m);
    const oppId = m.players.opponent.id;
    const open = m.status === MatchStatus.READY_TO_REVEAL || m.status === MatchStatus.REVEALED;
    if (!open) {
      v.answers = { [ME]: null, [oppId]: null };
      v.questions = v.questions.map(({ correctIndex, answer, tolerance, fact, ...rest }) => rest);
    }
    v.myProgress = m.progress?.[ME] ?? [];
    v.opponentFinished = !!m.finishedAt[oppId];
    v.myFinished = !!m.finishedAt[ME];
    // Nur für die Demo: wann der Bot fertig wird (würde ein echter Server nicht verraten)
    v.demoOpponentEtaMs = !v.opponentFinished && m.opponentFinishesAt ? Math.max(0, m.opponentFinishesAt - Date.now()) : null;
    delete v.progress;
    delete v.opponentFinishesAt;
    delete v.opponentDelayMs;
    return v;
  }

  // ───────────────────────── Profil & Einstellungen ─────────────────────────
  async getProfile() { await latency(10); return clone(this.state.profile); }

  async updateProfile(patch) {
    this.state.profile = { ...this.state.profile, ...patch, id: ME };
    // Name/Avatar auch in offenen Matches aktualisieren
    for (const m of this.state.matches) m.players.me = this.#me();
    this.#commit();
    return clone(this.state.profile);
  }

  async getSettings() { await latency(10); return clone(this.state.settings); }

  async updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    if (patch.timeMode) this.state.settings.timeMode = TimeMode.normalize(patch.timeMode);
    this.#commit();
    return clone(this.state.settings);
  }

  // ───────────────────────── Gegner ─────────────────────────
  async listOpponents() {
    await latency(30);
    return OPPONENTS.map((o) => ({ ...publicPlayer(o), isFriend: o.isFriend, tagline: o.tagline }))
      .sort((a, b) => Number(b.isFriend) - Number(a.isFriend));
  }

  // ───────────────────────── Duelle ─────────────────────────
  async createMatch({ opponentId = 'random', timeMode, categories = [] }) {
    await latency(150);
    const opp = opponentId === 'random'
      ? OPPONENTS[Math.floor(Math.random() * OPPONENTS.length)]
      : opponentById(opponentId);
    if (!opp) throw new Error('Gegner nicht gefunden');

    const questions = pickQuestions({ categories });
    const m = createDuelMatch({ id: uid(), questions, timeMode, me: this.#me(), opponent: publicPlayer(opp) });
    m.categories = categories;

    // Der Bot „spielt“ sofort – sein Ergebnis liegt verdeckt auf dem Server.
    m.answers[opp.id] = scoreAnswers(questions, simulateAnswers(questions, opp.skill, m.timeMode));
    const alreadyPlayed = Math.random() < 0.5;
    if (alreadyPlayed) m.finishedAt[opp.id] = Date.now() - Math.round(Math.random() * 60000);
    else m.opponentDelayMs = 4000 + Math.round(Math.random() * 9000); // wird zeitversetzt fertig

    this.state.matches.push(m);
    this.#commit();
    return this.#view(m);
  }

  async getMatch(id) {
    await latency(40);
    const m = this.#find(id);
    if (!m) return null;
    if (this.#tick(m)) this.#commit();
    return this.#view(m);
  }

  async listMatches() {
    await latency(40);
    this.#tickAll();
    return this.state.matches.map((m) => this.#view(m)).sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Zwischenstand speichern (unbewertet), z. B. wenn die App geschlossen wird. */
  async saveProgress(id, rawAnswers) {
    const m = this.#find(id);
    if (!m || m.finishedAt[ME]) return;
    m.progress[ME] = clone(rawAnswers);
    this.#commit();
  }

  /** Alle Antworten abgeben → Server bewertet, Ergebnis bleibt geheim. */
  async submitAnswers(id, rawAnswers) {
    await latency(250);
    const m = this.#find(id);
    if (!m) throw new Error('Match nicht gefunden');
    if (m.finishedAt[ME]) return this.#view(m);
    m.answers[ME] = scoreAnswers(m.questions, rawAnswers);
    m.finishedAt[ME] = Date.now();
    m.progress[ME] = [];
    const oppId = m.players.opponent.id;
    if (!m.finishedAt[oppId]) m.opponentFinishesAt = Date.now() + (m.opponentDelayMs ?? 6000);
    this.#tick(m);
    this.#commit();
    return this.#view(m);
  }

  async markRevealed(id) {
    const m = this.#find(id);
    if (!m) return null;
    this.#tick(m);
    if (m.status === MatchStatus.READY_TO_REVEAL) {
      m.status = MatchStatus.REVEALED;
      m.result = this.#result(m);
      this.#commit();
    }
    return this.#view(m);
  }

  async deleteMatch(id) {
    this.state.matches = this.state.matches.filter((m) => m.id !== id);
    this.#commit();
  }

  // ───────────────────────── Statistiken ─────────────────────────
  async getPlayerStats() {
    await latency(30);
    return computePlayerStats(this.state.matches);
  }

  async getHeadToHeadRecords() {
    await latency(30);
    return computeHeadToHead(this.state.matches);
  }

  /**
   * @param {'global'|'friends'|'week'} scope
   * @param {'points'|'winRate'|'estimate'} metric
   */
  async getLeaderboard(scope = 'global', metric = 'points') {
    await latency(60);
    const stats = computePlayerStats(this.state.matches);
    const weekly = computeWeekly(this.state.matches);
    const me = {
      ...this.#me(),
      isMe: true,
      isFriend: true,
      totalPoints: stats.totalPoints,
      duels: stats.duels,
      wins: stats.wins,
      estimateAccuracy: stats.estimateAccuracy,
      weekly,
    };
    const others = OPPONENTS.map((o) => ({ ...publicPlayer(o), isMe: false, isFriend: o.isFriend, ...o.base }));
    let pool = [me, ...others];
    if (scope === 'friends') pool = pool.filter((p) => p.isFriend);

    const valueOf = (p) => {
      const src = scope === 'week' ? p.weekly : p;
      if (metric === 'winRate') return src.duels ? src.wins / src.duels : 0;
      if (metric === 'estimate') return p.estimateAccuracy;
      return scope === 'week' ? p.weekly.points : p.totalPoints;
    };
    return pool
      .map((p) => ({
        id: p.id, name: p.name, avatar: p.avatar, color: p.color, isMe: p.isMe,
        value: valueOf(p),
        duels: scope === 'week' ? p.weekly.duels : p.duels,
      }))
      .sort((a, b) => b.value - a.value)
      .map((e, i) => ({ ...e, rank: i + 1 }));
  }

  // ───────────────────────── Party-Modus (Pass & Play) ─────────────────────────
  #findParty(id) {
    return this.state.parties.find((p) => p.id === id) ?? null;
  }

  /** Ergebnisse bleiben verborgen, bis ALLE Spieler fertig sind. */
  #partyView(p) {
    const v = clone(p);
    v.allFinished = p.players.every((pl) => p.finishedAt[pl.id]);
    if (!v.allFinished) {
      v.answers = Object.fromEntries(p.players.map((pl) => [pl.id, null]));
      v.questions = v.questions.map(({ correctIndex, answer, tolerance, fact, ...rest }) => rest);
    }
    v.nextPlayer = p.players.find((pl) => !p.finishedAt[pl.id]) ?? null;
    return v;
  }

  /** @param {{players:{name:string, avatar:string, color:string}[], timeMode}} opts */
  async createParty({ players, timeMode, categories = [] }) {
    await latency(120);
    if (players.length < PARTY_MIN_PLAYERS || players.length > PARTY_MAX_PLAYERS) throw new Error('Ungültige Spielerzahl');
    const party = createPartyMatch({
      id: uid(),
      questions: pickQuestions({ categories }),
      timeMode,
      players: players.map((p, i) => ({
        id: `p${i + 1}`,
        name: (p.name ?? '').trim().slice(0, 14) || `Spieler ${i + 1}`,
        avatar: p.avatar, color: p.color, isBot: false,
      })),
    });
    party.categories = categories;
    this.state.parties.push(party);
    this.#commit();
    return this.#partyView(party);
  }

  async getParty(id) {
    await latency(20);
    const p = this.#findParty(id);
    return p ? this.#partyView(p) : null;
  }

  async listParties() {
    await latency(20);
    return this.state.parties.map((p) => this.#partyView(p)).sort((a, b) => b.createdAt - a.createdAt);
  }

  async savePartyProgress(id, playerId, rawAnswers) {
    const p = this.#findParty(id);
    if (!p || p.finishedAt[playerId]) return;
    p.progress[playerId] = clone(rawAnswers);
    this.#commit();
  }

  async submitPartyAnswers(id, playerId, rawAnswers) {
    await latency(200);
    const p = this.#findParty(id);
    if (!p) throw new Error('Party nicht gefunden');
    if (!p.finishedAt[playerId]) {
      p.answers[playerId] = scoreAnswers(p.questions, rawAnswers);
      p.finishedAt[playerId] = Date.now();
      p.progress[playerId] = [];
      if (p.players.every((pl) => p.finishedAt[pl.id])) p.status = PartyStatus.READY_TO_REVEAL;
      this.#commit();
    }
    return this.#partyView(p);
  }

  async markPartyRevealed(id) {
    const p = this.#findParty(id);
    if (p && p.status === PartyStatus.READY_TO_REVEAL) {
      p.status = PartyStatus.REVEALED;
      this.#commit();
    }
  }

  async deleteParty(id) {
    this.state.parties = this.state.parties.filter((p) => p.id !== id);
    this.#commit();
  }

  async resetAll() {
    storage.clear();
    questionHistory.reset();
    this.state = defaultState();
    this.#seed();
  }
}
