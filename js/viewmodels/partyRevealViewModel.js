import { ViewModel } from '../core/viewModel.js';

/**
 * Spannungs-Auswertung für den Party-Modus (2–6 Spieler).
 * phase: 'intro' → 'round' (step 0…9) → 'final'
 */
export class PartyRevealViewModel extends ViewModel {
  constructor(backend, partyId) {
    super();
    this.backend = backend;
    this.partyId = partyId;
    this.phase = 'intro';
    this.step = -1;
  }

  async load() {
    const p = await this.backend.getParty(this.partyId);
    if (!p) throw new Error('Party nicht gefunden');
    this.party = p;
    this.ready = p.allFinished;
    if (!this.ready) return;
    this.players = p.players;
    const cum = Object.fromEntries(this.players.map((pl) => [pl.id, 0]));
    this.rounds = p.questions.map((q) => {
      const results = {};
      for (const pl of this.players) {
        const a = p.answers[pl.id].find((x) => x.questionId === q.id);
        cum[pl.id] += a.points;
        results[pl.id] = a;
      }
      return { question: q, results, cum: { ...cum } };
    });
    this.totals = { ...cum };
    this.hits = Object.fromEntries(this.players.map((pl) => [pl.id, p.answers[pl.id].filter((a) => a.correct).length]));
    this.scale = Math.max(100, ...Object.values(cum));
    // Rangliste mit geteilten Plätzen bei Gleichstand
    const sorted = [...this.players].sort((a, b) => cum[b.id] - cum[a.id]);
    this.ranking = sorted.map((pl, i) => ({
      player: pl,
      points: cum[pl.id],
      hits: this.hits[pl.id],
      rank: sorted.findIndex((x) => cum[x.id] === cum[pl.id]) + 1,
    }));
    this.winners = this.ranking.filter((r) => r.rank === 1).map((r) => r.player);
  }

  get total() { return this.rounds.length; }
  get round() { return this.rounds[this.step] ?? null; }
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

  get roundStory() {
    const r = this.round;
    if (!r) return null;
    const pts = this.players.map((p) => r.results[p.id].points);
    const best = Math.max(...pts);
    const roundBest = best > 0 ? this.players.filter((p) => r.results[p.id].points === best) : [];
    const before = this.leadersAt(this.step - 1);
    const now = this.leadersAt(this.step);
    let leadChange = null;
    if (now.length === 1 && !(before.length === 1 && before[0] === now[0])) {
      leadChange = { type: before.length ? 'overtake' : 'lead', player: this.playerById(now[0]) };
    } else if (now.length > 1 && before.length === 1) {
      leadChange = { type: 'tie', players: now.map((id) => this.playerById(id)) };
    }
    return { roundBest, leadChange, leaders: now };
  }

  next() {
    if (this.phase === 'intro') { this.phase = 'round'; this.step = 0; }
    else if (this.phase === 'round' && this.step < this.total - 1) this.step++;
    else if (this.phase === 'round') { this.#final(); return; }
    this.notify('step');
  }

  skip() {
    this.step = this.total - 1;
    this.#final();
  }

  #final() {
    this.phase = 'final';
    this.backend.markPartyRevealed(this.partyId);
    this.notify('final');
  }
}
