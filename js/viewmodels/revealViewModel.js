import { ViewModel } from '../core/viewModel.js';
import { MatchStatus, outcomeOf } from '../models/models.js';

/**
 * Spannungs-Auswertung: Frage für Frage werden die Punkte beider Spieler
 * aufgedeckt und die Balken wachsen.
 * phase: 'intro' → 'round' (step 0…9) → 'final'
 */
export class RevealViewModel extends ViewModel {
  constructor(backend, matchId) {
    super();
    this.backend = backend;
    this.matchId = matchId;
    this.phase = 'intro';
    this.step = -1;
  }

  async load() {
    const m = await this.backend.getMatch(this.matchId);
    if (!m) throw new Error('Match nicht gefunden');
    this.match = m;
    this.ready = m.status === MatchStatus.READY_TO_REVEAL || m.status === MatchStatus.REVEALED;
    if (!this.ready) return;
    this.alreadyRevealed = m.status === MatchStatus.REVEALED;
    this.me = m.players.me;
    this.opp = m.players.opponent;
    const mine = m.answers.me;
    const theirs = m.answers[this.opp.id];
    let cm = 0, co = 0;
    this.rounds = m.questions.map((q) => {
      const a = mine.find((x) => x.questionId === q.id);
      const b = theirs.find((x) => x.questionId === q.id);
      cm += a.points; co += b.points;
      return { question: q, mine: a, theirs: b, cumMine: cm, cumOpp: co };
    });
    this.totalMine = cm;
    this.totalOpp = co;
    this.scale = Math.max(cm, co, 100);
    this.outcome = outcomeOf(cm, co);
    this.hitsMine = mine.filter((a) => a.correct).length;
    this.hitsOpp = theirs.filter((a) => a.correct).length;
  }

  get round() { return this.rounds[this.step] ?? null; }
  get total() { return this.rounds.length; }

  scoreAt(step) {
    if (step < 0) return { me: 0, opp: 0 };
    const r = this.rounds[Math.min(step, this.total - 1)];
    return { me: r.cumMine, opp: r.cumOpp };
  }

  leaderAt(step) {
    const s = this.scoreAt(step);
    return s.me > s.opp ? 'me' : s.me < s.opp ? 'opp' : null;
  }

  /** Was ist in dieser Runde passiert? */
  get roundStory() {
    const r = this.round;
    if (!r) return null;
    const before = this.leaderAt(this.step - 1);
    const now = this.leaderAt(this.step);
    const roundWinner = r.mine.points > r.theirs.points ? 'me' : r.mine.points < r.theirs.points ? 'opp' : null;
    let leadChange = null;
    if (now && now !== before) leadChange = before ? `overtake-${now}` : `lead-${now}`;
    else if (!now && before) leadChange = 'tie';
    return { roundWinner, leadChange, leader: now };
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
    this.backend.markRevealed(this.matchId);
    this.notify('final');
  }
}
