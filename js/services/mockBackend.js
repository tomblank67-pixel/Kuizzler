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
import { accounts } from './accounts.js';
import * as P from './progression.js';
import { dailyQuestions, emojiRow } from './daily.js';
import { HIT_THRESHOLD, sumPoints } from './scoring.js';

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
    this.account = accounts.active();
    if (!this.account) return; // nicht eingeloggt → Login-Bildschirm
    // Profil immer aus dem Konto übernehmen (Name, Avatar, Farbe, Freundescode)
    const { name, avatar, color, code } = this.account;
    this.state.profile = { ...this.state.profile, id: ME, name, avatar, color, code };
    if (!this.state.seeded) this.#seed();
    else this.#commit();
  }

  #commit() {
    storage.save(this.state);
  }

  /** Belohnungen an die Oberfläche melden (Toast / Rangaufstieg) */
  #emit(rewards) {
    const list = (Array.isArray(rewards) ? rewards : [rewards]).filter(Boolean);
    for (const r of list) window.dispatchEvent(new CustomEvent('kuizzler:reward', { detail: r }));
    return list;
  }

  #emitFriends() {
    window.dispatchEvent(new CustomEvent('kuizzler:friends'));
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
    if (this.account) this.account = accounts.update(this.account.id, patch) ?? this.account;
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
      this.#onDuelFinished(m);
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
  async getLeaderboard(scope = 'global', metric = 'bp') {
    await latency(60);
    const stats = computePlayerStats(this.state.matches);
    const weekly = computeWeekly(this.state.matches);
    const pr = this.state.progress;
    const me = {
      ...this.#me(),
      isMe: true,
      isFriend: true,
      totalPoints: stats.totalPoints,
      duels: stats.duels,
      wins: stats.wins,
      estimateAccuracy: stats.estimateAccuracy,
      bp: pr.bp,
      weekly: { ...weekly, bp: P.bpSince(pr, 7) },
    };
    let pool;
    if (scope === 'friends') {
      // Echte Freunde (Daten aus ihrer zuletzt empfangenen Profilkarte)
      const friends = Object.values(this.state.friends).filter((f) => f.status === 'friend').map((f) => {
        const c = f.card ?? {};
        const st = c.stats ?? {};
        return {
          id: f.code, name: c.name ?? f.name, avatar: c.avatar ?? f.avatar, color: c.color ?? f.color, isMe: false, isRealFriend: true,
          totalPoints: st.totalPoints ?? 0, duels: st.duels ?? 0, wins: st.wins ?? 0, estimateAccuracy: st.estimateAccuracy ?? 0,
          bp: c.bp ?? 0, weekly: { points: 0, duels: 0, wins: 0, bp: c.bpWeek ?? 0 },
        };
      });
      pool = [me, ...friends];
    } else {
      const others = OPPONENTS.map((o) => ({
        ...publicPlayer(o), isMe: false, isFriend: o.isFriend, ...o.base,
        bp: Math.round(o.base.totalPoints / 25),
        weekly: { ...o.base.weekly, bp: Math.round(o.base.weekly.points / 12) },
      }));
      pool = [me, ...others];
    }

    const valueOf = (p) => {
      const src = scope === 'week' ? p.weekly : p;
      if (metric === 'bp') return scope === 'week' ? p.weekly.bp : p.bp;
      if (metric === 'winRate') return src.duels ? src.wins / src.duels : 0;
      if (metric === 'estimate') return p.estimateAccuracy;
      return scope === 'week' ? p.weekly.points : p.totalPoints;
    };
    return pool
      .map((p) => ({
        id: p.id, name: p.name, avatar: p.avatar, color: p.color, isMe: p.isMe, isRealFriend: !!p.isRealFriend,
        value: valueOf(p),
        duels: scope === 'week' ? p.weekly.duels : p.duels,
        rankInfo: P.rankFor(scope === 'week' ? p.bp : p.bp).rank,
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
      const pr = this.state.progress;
      this.#emit([P.award(pr, 20, 'Party-Runde gespielt', '🎉'), ...P.track(pr, 'party_finished')]);
      this.#commit();
    }
  }

  async deleteParty(id) {
    this.state.parties = this.state.parties.filter((p) => p.id !== id);
    this.#commit();
  }

  // ───────────────────────── Gehirnpunkte & Fortschritt ─────────────────────────
  #onDuelFinished(m) {
    const pr = this.state.progress;
    const t = matchTotals(m);
    const mine = m.answers[ME] ?? [];
    const won = t.me > t.opp;
    const correct = mine.filter((a) => a.correct).length;
    const estHits = mine.filter((a) => a.correct && m.questions.find((q) => q.id === a.questionId)?.type === QuestionType.ESTIMATE).length;
    const rewards = [P.award(pr, t.me / 10 + (won ? 30 : t.me === t.opp ? 10 : 0), `Duell gegen ${m.players.opponent.name}${won ? ' gewonnen' : ''}`, won ? '🏆' : '⚔️')];
    rewards.push(...P.track(pr, 'duel_finished', { won, points: t.me, correct, estHits }));
    this.#emit(rewards);
  }

  async getProgress() {
    await latency(10);
    const pr = this.state.progress;
    const missions = P.missionView(pr);
    this.#commit();
    return {
      bp: pr.bp,
      rank: P.rankFor(pr.bp),
      ledger: pr.ledger.slice(0, 20),
      loginDays: pr.loginDays.slice(-60),
      loginStreak: P.loginStreak(pr),
      bestLoginStreak: pr.bestLoginStreak,
      dailyStreak: P.dailyStreak(pr),
      bestDailyStreak: pr.bestDailyStreak,
      dailyDays: Object.keys(pr.daily),
      todayDaily: pr.daily[P.dateKey()] ?? null,
      missions,
      bpWeek: P.bpSince(pr, 7),
    };
  }

  /** Erster Besuch des Tages → Login-Bonus */
  async claimLogin() {
    if (!this.account) return null;
    const res = P.claimLogin(this.state.progress);
    if (res) { this.#commit(); }
    return res;
  }

  // ───────────────────────── Tagesquiz ─────────────────────────
  async getDaily(key = P.dateKey()) {
    await latency(20);
    const pr = this.state.progress;
    const played = pr.daily[key] ?? null;
    const questions = dailyQuestions(key);
    return {
      key,
      played: played ? clone(played) : null,
      questions: played ? questions : questions.map(({ correctIndex, answer, tolerance, fact, ...rest }) => rest),
      progress: pr.dailyProgress[key] ?? [],
      streak: P.dailyStreak(pr),
      bestStreak: pr.bestDailyStreak,
    };
  }

  async saveDailyProgress(key, rawAnswers) {
    const pr = this.state.progress;
    if (pr.daily[key]) return;
    pr.dailyProgress = { [key]: clone(rawAnswers) };
    this.#commit();
  }

  async submitDaily(key, rawAnswers) {
    await latency(150);
    const pr = this.state.progress;
    if (!pr.daily[key]) {
      const questions = dailyQuestions(key);
      const answers = scoreAnswers(questions, rawAnswers);
      const score = sumPoints(answers);
      const correct = answers.filter((a) => a.correct).length;
      const estHits = answers.filter((a) => a.correct && questions.find((q) => q.id === a.questionId)?.type === QuestionType.ESTIMATE).length;
      pr.daily[key] = { score, correct, total: questions.length, answers, row: emojiRow(answers), finishedAt: Date.now() };
      pr.dailyProgress = {};
      const streak = P.dailyStreak(pr);
      pr.bestDailyStreak = Math.max(pr.bestDailyStreak, streak);
      const rewards = [P.award(pr, score / 5, 'Tagesquiz gespielt', '📅')];
      if (correct === questions.length) rewards.push(P.award(pr, 100, 'Tagesquiz: alles richtig!', '💯'));
      if (streak > 1) rewards.push(P.award(pr, Math.min(10 * streak, 100), `Tagesquiz-Streak: ${streak} Tage`, '🔥'));
      rewards.push(...P.track(pr, 'daily_finished', { points: score, correct, estHits }));
      pr.daily[key].bp = rewards.filter(Boolean).reduce((s, r) => s + r.amount, 0);
      this.#commit();
      this.#emit(rewards);
    }
    return this.getDaily(key);
  }

  // ───────────────────────── Online-Runden werten ─────────────────────────
  /**
   * Wertet eine Online-Runde einmalig aus: Gehirnpunkte, Missionen und
   * Bilanz gegen jeden Mitspieler (über dessen Freundescode).
   */
  async recordOnlineResult({ gameId, players, questions, results, myId }) {
    const pr = this.state.progress;
    if (!gameId || pr.onlineGames.includes(gameId) || !results?.[myId]) return [];
    pr.onlineGames = [gameId, ...pr.onlineGames].slice(0, 100);
    const totals = Object.fromEntries(players.map((p) => [p.id, sumPoints(results[p.id])]));
    const mine = totals[myId];
    const place = 1 + players.filter((p) => totals[p.id] > mine).length;
    const won = place === 1 && players.filter((p) => totals[p.id] === mine).length === 1;
    const myAnswers = results[myId];
    const correct = myAnswers.filter((a) => a.correct).length;
    const estHits = myAnswers.filter((a) => a.correct && questions.find((q) => q.id === a.questionId)?.type === QuestionType.ESTIMATE).length;
    const placeBonus = [40, 20, 10][place - 1] ?? 5;
    const rewards = [P.award(pr, mine / 10 + placeBonus, `Online-Runde: Platz ${place} von ${players.length}`, place === 1 ? '🥇' : '🌐')];
    rewards.push(...P.track(pr, 'online_finished', { won, points: mine, correct, estHits }));
    for (const p of players) {
      if (p.id === myId || !p.code) continue;
      const outcome = mine > totals[p.id] ? 'win' : mine < totals[p.id] ? 'loss' : 'draw';
      P.recordPeer(pr, p, outcome, gameId);
    }
    this.#commit();
    return this.#emit(rewards);
  }

  // ───────────────────────── Freunde ─────────────────────────
  /** Öffentliche Profilkarte, die Freunde von mir sehen */
  async getMyCard() {
    const pr = this.state.progress;
    const stats = computePlayerStats(this.state.matches);
    const today = P.dateKey();
    const d = pr.daily[today];
    return {
      code: this.account?.code,
      name: this.state.profile.name,
      avatar: this.state.profile.avatar,
      color: this.state.profile.color,
      bp: pr.bp,
      bpWeek: P.bpSince(pr, 7),
      rankId: P.rankFor(pr.bp).rank.id,
      loginStreak: P.loginStreak(pr),
      dailyStreak: P.dailyStreak(pr),
      daily: d ? { date: today, score: d.score, correct: d.correct, row: d.row } : null,
      stats: { duels: stats.duels, wins: stats.wins, winRate: stats.winRate, totalPoints: stats.totalPoints, estimateAccuracy: stats.estimateAccuracy },
      ts: Date.now(),
    };
  }

  async getFriends() {
    const pr = this.state.progress;
    return Object.values(this.state.friends)
      .map((f) => ({ ...clone(f), record: pr.peers[f.code] ? clone(pr.peers[f.code]) : null }))
      .sort((a, b) => (b.status === 'incoming') - (a.status === 'incoming') || (b.card?.bp ?? 0) - (a.card?.bp ?? 0));
  }

  async getFriend(code) {
    return (await this.getFriends()).find((f) => f.code === code) ?? null;
  }

  /** Bilanz gegen einen Mitspieler (auch wenn noch kein Freund) */
  async getPeerRecord(code) {
    const r = this.state.progress.peers[code];
    return r ? clone(r) : null;
  }

  #applyCard(f, card) {
    if (!card) return;
    f.card = clone(card);
    f.name = card.name ?? f.name;
    f.avatar = card.avatar ?? f.avatar;
    f.color = card.color ?? f.color;
    f.lastSeen = Date.now();
  }

  /** Eigene Freundschaftsanfrage per Code */
  async requestFriend(code, card = null) {
    if (code === this.account?.code) throw new Error('Das ist dein eigener Code 😄');
    const f = this.state.friends[code];
    if (f?.status === 'friend') return 'friend';
    if (f?.status === 'incoming') { f.status = 'friend'; f.since = Date.now(); this.#commit(); this.#emitFriends(); return 'accepted'; }
    this.state.friends[code] = { code, name: card?.name ?? 'Unbekannt', avatar: card?.avatar ?? '❔', color: card?.color ?? '#94a3b8', since: Date.now(), ...(f ?? {}), status: 'outgoing' };
    this.#applyCard(this.state.friends[code], card);
    this.#commit();
    this.#emitFriends();
    return 'outgoing';
  }

  /** Eingehende Anfrage (über Presence) */
  async receiveFriendRequest(card) {
    const code = card?.code;
    if (!code || code === this.account?.code) return null;
    const f = this.state.friends[code];
    if (f?.status === 'friend') { this.#applyCard(f, card); this.#commit(); return 'friend'; }
    if (f?.status === 'outgoing') { f.status = 'friend'; f.since = Date.now(); this.#applyCard(f, card); this.#commit(); this.#emitFriends(); return 'accepted'; }
    this.state.friends[code] = { code, status: 'incoming', since: Date.now() };
    this.#applyCard(this.state.friends[code], card);
    this.#commit();
    this.#emitFriends();
    return 'incoming';
  }

  async acceptFriend(code) {
    const f = this.state.friends[code];
    if (!f) return;
    f.status = 'friend';
    f.since = Date.now();
    this.#commit();
    this.#emitFriends();
  }

  /** Gegenseite hat angenommen */
  async friendAccepted(card) {
    const f = this.state.friends[card?.code];
    if (!f || f.status === 'friend') return;
    f.status = 'friend';
    f.since = Date.now();
    this.#applyCard(f, card);
    this.#commit();
    this.#emitFriends();
  }

  async removeFriend(code) {
    delete this.state.friends[code];
    this.#commit();
    this.#emitFriends();
  }

  /** Neue Profilkarte eines bekannten Kontakts speichern */
  async updateCard(card) {
    const f = this.state.friends[card?.code];
    if (!f) return;
    this.#applyCard(f, card);
    this.#commit();
  }

  async resetAll() {
    storage.clear();
    questionHistory.reset();
    this.state = defaultState();
    if (this.account) {
      const { name, avatar, color, code } = this.account;
      this.state.profile = { ...this.state.profile, name, avatar, color, code };
    }
    this.#seed();
  }
}
