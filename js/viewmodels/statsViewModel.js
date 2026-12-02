import { ViewModel } from '../core/viewModel.js';

/** Eigene Statistiken + Head-to-Head-Bilanzen */
export class StatsViewModel extends ViewModel {
  constructor(backend) {
    super();
    this.backend = backend;
  }

  async load() {
    const [stats, records, profile] = await Promise.all([
      this.backend.getPlayerStats(),
      this.backend.getHeadToHeadRecords(),
      this.backend.getProfile(),
    ]);
    Object.assign(this, { stats, records, profile });
  }

  record(opponentId) {
    return this.records.find((r) => r.opponent.id === opponentId) ?? null;
  }

  /** Kurzer Satz wie „3 Siege – 1 Niederlage gegen Max“ */
  static summary(r) {
    const s = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    let txt = `${s(r.wins, 'Sieg', 'Siege')} – ${s(r.losses, 'Niederlage', 'Niederlagen')}`;
    if (r.draws) txt += ` – ${s(r.draws, 'Remis', 'Remis')}`;
    return `${txt} gegen ${r.opponent.name}`;
  }
}

/** Ranglisten mit Bereich (scope) und Kennzahl (metric) */
export class LeaderboardViewModel extends ViewModel {
  constructor(backend) {
    super();
    this.backend = backend;
    this.scope = 'global';
    this.metric = 'points';
    this.entries = [];
  }

  async load() {
    this.entries = await this.backend.getLeaderboard(this.scope, this.metric);
    this.notify('entries');
  }

  async setScope(scope) { this.scope = scope; await this.load(); }
  async setMetric(metric) { this.metric = metric; await this.load(); }

  get me() { return this.entries.find((e) => e.isMe); }
}
