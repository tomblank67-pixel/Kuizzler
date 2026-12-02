import { ViewModel } from '../core/viewModel.js';
import { MatchStatus } from '../models/models.js';
import { matchTotals } from '../services/stats.js';

export class HomeViewModel extends ViewModel {
  constructor(backend) {
    super();
    this.backend = backend;
    this._poll = null;
  }

  async load() {
    const [profile, settings, matches, stats, board, parties] = await Promise.all([
      this.backend.getProfile(),
      this.backend.getSettings(),
      this.backend.listMatches(),
      this.backend.getPlayerStats(),
      this.backend.getLeaderboard('global', 'bp'),
      this.backend.listParties(),
    ]);
    Object.assign(this, { profile, settings, matches, stats, parties });
    await this.loadProgress();
    this.rank = board.find((e) => e.isMe)?.rank ?? '–';
    this._signature = this.#sig(matches);
  }

  async loadProgress() {
    const [progress, friends] = await Promise.all([this.backend.getProgress(), this.backend.getFriends()]);
    this.progress = progress;
    this.friends = friends;
  }

  #sig(matches) {
    return matches.map((m) => m.id + m.status).join('|');
  }

  get activeMatches() {
    return this.matches.filter((m) => m.status !== MatchStatus.REVEALED);
  }

  get recentMatches() {
    return this.matches
      .filter((m) => m.status === MatchStatus.REVEALED)
      .slice(0, 3)
      .map((m) => ({ ...m, totals: matchTotals(m) }));
  }

  /** Laufende Partys + die letzte abgeschlossene */
  get visibleParties() {
    const open = this.parties.filter((p) => p.status !== 'revealed');
    const last = this.parties.find((p) => p.status === 'revealed');
    return last ? [...open, last] : open;
  }

  get readyCount() {
    return this.matches.filter((m) => m.status === MatchStatus.READY_TO_REVEAL).length;
  }

  async setTimeMode(tm) {
    this.settings = await this.backend.updateSettings({ timeMode: tm });
    this.notify('settings');
  }

  async dismissInstallHint() {
    this.settings = await this.backend.updateSettings({ installHintDismissed: true });
  }

  startPolling(ms = 2000) {
    this._poll = setInterval(async () => {
      const matches = await this.backend.listMatches();
      const sig = this.#sig(matches);
      if (sig !== this._signature) {
        const becameReady = matches.some((m) => m.status === MatchStatus.READY_TO_REVEAL &&
          this.matches.find((o) => o.id === m.id)?.status === MatchStatus.WAITING_FOR_OPPONENT);
        this.matches = matches;
        this._signature = sig;
        this.notify('matches', { becameReady });
      }
    }, ms);
  }

  dispose() { clearInterval(this._poll); }
}
