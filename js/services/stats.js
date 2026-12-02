import { MatchStatus, QuestionType, createPlayerStats, createHeadToHeadRecord, outcomeOf } from '../models/models.js';
import { sumPoints } from './scoring.js';

const ME = 'me';

export function matchTotals(match) {
  const oppId = match.players.opponent.id;
  return { me: sumPoints(match.answers[ME]), opp: sumPoints(match.answers[oppId]) };
}

const revealed = (matches) =>
  matches.filter((m) => m.status === MatchStatus.REVEALED).sort((a, b) => a.createdAt - b.createdAt);

/** PlayerStats für den lokalen Spieler (nur ausgewertete Duelle zählen). */
export function computePlayerStats(matches) {
  const done = revealed(matches);
  let wins = 0, losses = 0, draws = 0, total = 0, best = 0;
  let answered = 0, hits = 0, estPoints = 0, estCount = 0;
  let streak = 0, bestStreak = 0;

  for (const m of done) {
    const t = matchTotals(m);
    const o = outcomeOf(t.me, t.opp);
    if (o === 'win') { wins++; streak++; bestStreak = Math.max(bestStreak, streak); }
    else { streak = 0; if (o === 'loss') losses++; else draws++; }
    total += t.me;
    best = Math.max(best, t.me);
    for (const a of m.answers[ME] ?? []) {
      answered++;
      if (a.correct) hits++;
      const q = m.questions.find((x) => x.id === a.questionId);
      if (q?.type === QuestionType.ESTIMATE) { estPoints += a.points; estCount++; }
    }
  }
  const duels = done.length;
  return createPlayerStats({
    duels, wins, losses, draws,
    winRate: duels ? wins / duels : 0,
    totalPoints: total,
    avgPoints: duels ? Math.round(total / duels) : 0,
    bestScore: best,
    hitRate: answered ? hits / answered : 0,
    estimateAccuracy: estCount ? estPoints / (estCount * 100) : 0,
    currentStreak: streak,
    bestStreak,
  });
}

/** Head-to-Head-Bilanzen gegen alle Gegner. */
export function computeHeadToHead(matches) {
  const map = new Map();
  for (const m of revealed(matches)) {
    const opp = m.players.opponent;
    if (!map.has(opp.id)) map.set(opp.id, { rec: createHeadToHeadRecord(opp), sumMe: 0, sumOpp: 0 });
    const entry = map.get(opp.id);
    const r = entry.rec;
    const t = matchTotals(m);
    const outcome = outcomeOf(t.me, t.opp);
    r.duels++;
    r[outcome === 'win' ? 'wins' : outcome === 'loss' ? 'losses' : 'draws']++;
    entry.sumMe += t.me;
    entry.sumOpp += t.opp;
    r.streak = r.streak && r.streak.type === outcome ? { type: outcome, count: r.streak.count + 1 } : { type: outcome, count: 1 };
    r.lastMatch = { matchId: m.id, date: m.createdAt, myPoints: t.me, oppPoints: t.opp, outcome };
    r.matches.unshift(r.lastMatch);
    r.opponent = opp;
  }
  return [...map.values()]
    .map(({ rec, sumMe, sumOpp }) => ({
      ...rec,
      avgMyPoints: Math.round(sumMe / rec.duels),
      avgOppPoints: Math.round(sumOpp / rec.duels),
    }))
    .sort((a, b) => b.lastMatch.date - a.lastMatch.date);
}

/** Wochenwerte des lokalen Spielers */
export function computeWeekly(matches) {
  const since = Date.now() - 7 * 24 * 3600 * 1000;
  const week = revealed(matches).filter((m) => m.createdAt >= since);
  let points = 0, wins = 0;
  for (const m of week) {
    const t = matchTotals(m);
    points += t.me;
    if (t.me > t.opp) wins++;
  }
  return { points, duels: week.length, wins };
}
