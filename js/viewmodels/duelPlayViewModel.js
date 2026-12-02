import { ViewModel } from '../core/viewModel.js';
import { QuestionType } from '../models/models.js';

/**
 * Steuert den Ablauf eines Duells: Frage anzeigen → Antwort einloggen → nächste.
 * Punkte sind hier NICHT bekannt – bewertet wird erst serverseitig.
 *
 * Events: 'question' | 'timer' | 'estimate' | 'locked' | 'submitting' | 'finished'
 */
export class DuelPlayViewModel extends ViewModel {
  constructor(backend, matchId) {
    super();
    this.backend = backend;
    this.matchId = matchId;
    this.match = null;
    this.answers = [];
    this.index = 0;
    this.phase = 'loading';
    this.selected = null;
    this.estimate = null;
    this.touched = false;
    this.timedOut = false;
    this.remainingMs = 0;
    this._interval = null;
    this._advanceTimer = null;
    this._lastSecond = null;
    this.disposed = false;
  }

  async load() {
    this.match = await this.backend.getMatch(this.matchId);
    if (!this.match) throw new Error('Match nicht gefunden');
    if (this.match.myFinished) { this.phase = 'finished'; return; }
    this.answers = [...(this.match.myProgress ?? [])];
    this.index = this.answers.length;
  }

  start() {
    if (this.phase === 'finished') return;
    if (this.index >= this.total) this.#finish();
    else this.#beginQuestion();
  }

  get total() { return this.match.questions.length; }
  get question() { return this.match.questions[this.index]; }
  get opponent() { return this.match.players.opponent; }
  get timed() { return this.match.timeMode.kind === 'timed'; }
  get limitMs() { return this.timed ? this.match.timeMode.seconds * 1000 : 0; }
  get fraction() { return this.timed ? this.remainingMs / this.limitMs : 1; }
  get secondsLeft() { return Math.ceil(this.remainingMs / 1000); }

  /** 'none' | 'ok' | 'warning' | 'critical' */
  get urgency() {
    if (!this.timed) return 'none';
    if (this.remainingMs <= 3500 || this.fraction <= 0.2) return 'critical';
    if (this.fraction <= 0.45) return 'warning';
    return 'ok';
  }

  #beginQuestion() {
    const q = this.question;
    this.selected = null;
    this.touched = false;
    this.timedOut = false;
    this.estimate = q.type === QuestionType.ESTIMATE ? this.#defaultEstimate(q) : null;
    this.phase = 'question';
    this.startedAt = performance.now();
    this.remainingMs = this.limitMs;
    this._lastSecond = null;
    this.notify('question');
    if (this.timed) this.#startTimer();
  }

  #defaultEstimate(q) {
    const mid = (q.min + q.max) / 2;
    return Math.round(mid / q.step) * q.step;
  }

  #startTimer() {
    this.#stopTimer();
    this._interval = setInterval(() => {
      const elapsed = performance.now() - this.startedAt;
      this.remainingMs = Math.max(0, this.limitMs - elapsed);
      const sec = this.secondsLeft;
      const newSecond = sec !== this._lastSecond;
      this._lastSecond = sec;
      this.notify('timer', { newSecond });
      if (this.remainingMs <= 0) this.#timeout();
    }, 100);
  }

  #stopTimer() {
    clearInterval(this._interval);
    this._interval = null;
  }

  selectOption(i) {
    if (this.phase !== 'question') return;
    this.selected = i;
    this.#lock(i);
  }

  setEstimate(v) {
    if (this.phase !== 'question') return;
    const q = this.question;
    const n = Number(v);
    if (Number.isNaN(n)) return;
    this.estimate = Math.min(q.max, Math.max(q.min, Math.round(n / q.step) * q.step));
    this.touched = true;
    this.notify('estimate');
  }

  nudgeEstimate(direction) {
    const q = this.question;
    const range = (q.max - q.min) / q.step;
    const big = range > 400 ? q.step * Math.pow(10, Math.floor(Math.log10(range / 100))) : q.step;
    this.setEstimate(this.estimate + direction * big);
  }

  submitEstimate() {
    if (this.phase !== 'question') return;
    this.#lock(this.estimate);
  }

  #timeout() {
    if (this.phase !== 'question') return;
    const q = this.question;
    const value = q.type === QuestionType.ESTIMATE && this.touched ? this.estimate : null;
    this.#lock(value, true);
  }

  #lock(value, timedOut = false) {
    this.#stopTimer();
    this.phase = 'locked';
    this.timedOut = timedOut;
    this.answers.push({
      questionId: this.question.id,
      value,
      timeMs: Math.round(performance.now() - this.startedAt),
      timedOut,
    });
    this.backend.saveProgress(this.matchId, this.answers);
    this.notify('locked', { timedOut });
    this._advanceTimer = setTimeout(() => this.#advance(), timedOut ? 1400 : 850);
  }

  #advance() {
    if (this.disposed) return;
    this.index++;
    if (this.index >= this.total) this.#finish();
    else this.#beginQuestion();
  }

  async #finish() {
    this.phase = 'submitting';
    this.notify('submitting');
    await this.backend.submitAnswers(this.matchId, this.answers);
    if (this.disposed) return;
    this.phase = 'finished';
    this.notify('finished');
  }

  dispose() {
    this.disposed = true;
    this.#stopTimer();
    clearTimeout(this._advanceTimer);
  }
}
