/**
 * Reines Daten-Modell für die Mehrspieler-Auswertung (Party & Online).
 * Eingabe: { players, questions (mit Lösungen), answers: {playerId: bewertete Antworten} }
 * Schritte: -1 = Intro, 0…9 = Fragen, total = Endergebnis
 */
export class MultiRevealModel {
  constructor({ players, questions, answers }) {
    this.players = players;
    this.questions = questions;
    const cum = Object.fromEntries(players.map((pl) => [pl.id, 0]));
    this.rounds = questions.map((q) => {
      const results = {};
      for (const pl of players) {
        const a = (answers[pl.id] ?? []).find((x) => x.questionId === q.id) ?? { questionId: q.id, value: null, points: 0, correct: false, timedOut: true };
        cum[pl.id] += a.points;
        results[pl.id] = a;
      }
      return { question: q, results, cum: { ...cum } };
    });
    this.totals = { ...cum };
    this.hits = Object.fromEntries(players.map((pl) => [pl.id, (answers[pl.id] ?? []).filter((a) => a.correct).length]));
    this.scale = Math.max(100, ...Object.values(cum));
    const sorted = [...players].sort((a, b) => cum[b.id] - cum[a.id]);
    this.ranking = sorted.map((pl) => ({
      player: pl,
      points: cum[pl.id],
      hits: this.hits[pl.id],
      rank: sorted.findIndex((x) => cum[x.id] === cum[pl.id]) + 1,
    }));
    this.winners = this.ranking.filter((r) => r.rank === 1).map((r) => r.player);
  }

  get total() { return this.rounds.length; }
  playerById(id) { return this.players.find((p) => p.id === id); }

  scoreAt(step) {
    if (step < 0) return Object.fromEntries(this.players.map((p) => [p.id, 0]));
    return this.rounds[Math.min(step, this.total - 1)].cum;
  }

  /** IDs aller Führenden (leer, solange niemand Punkte hat) */
  leadersAt(step) {
    const s = this.scoreAt(step);
    const max = Math.max(...Object.values(s));
    if (max <= 0) return [];
    return Object.keys(s).filter((id) => s[id] === max);
  }

  storyAt(step) {
    const r = this.rounds[step];
    const pts = this.players.map((p) => r.results[p.id].points);
    const best = Math.max(...pts);
    const roundBest = best > 0 ? this.players.filter((p) => r.results[p.id].points === best) : [];
    const before = this.leadersAt(step - 1);
    const now = this.leadersAt(step);
    let leadChange = null;
    if (now.length === 1 && !(before.length === 1 && before[0] === now[0])) {
      leadChange = { type: before.length ? 'overtake' : 'lead', player: this.playerById(now[0]) };
    } else if (now.length > 1 && before.length === 1) {
      leadChange = { type: 'tie', players: now.map((id) => this.playerById(id)) };
    }
    return { roundBest, leadChange, leaders: now };
  }
}
