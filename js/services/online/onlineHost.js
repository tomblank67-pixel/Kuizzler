/**
 * OnlineHost – das Handy, das den Raum erstellt, ist der „Server“.
 * Es verwaltet Spieler, zieht die Fragen, bewertet alle Antworten und
 * steuert die gemeinsame Auswertung. Der Host spielt selbst mit.
 *
 * Geheimhaltung: Mitspieler bekommen Fragen OHNE Lösungen und erst
 * nach dem letzten Abgeben alle Ergebnisse.
 */
import { ViewModel } from '../../core/viewModel.js';
import { TimeMode } from '../../models/models.js';
import { pickQuestions, QUESTIONS_PER_DUEL } from '../mockBackend.js';
import { scoreAnswers } from '../scoring.js';
import { loadPeer, peerOptions, roomPeerId, randomCode, randomId } from './transport.js';

const STORAGE = 'kuizzler.online.host';
export const MAX_ONLINE_PLAYERS = 8;
const HOST_ID = 'host';

export class OnlineHost extends ViewModel {
  constructor(data) {
    super();
    this.isHost = true;
    this.data = data;
    this.myId = HOST_ID;
    this.peer = null;
    this.conns = new Map(); // playerId → DataConnection
    this.lastSeen = new Map();
    this.status = 'connecting'; // connecting | online | offline
    this.closed = false;
  }

  static create({ profile, timeMode, categories }) {
    return new OnlineHost({
      code: randomCode(),
      phase: 'lobby',
      settings: { timeMode: TimeMode.normalize(timeMode), categories: categories ?? [] },
      players: [{ id: HOST_ID, name: profile.name, avatar: profile.avatar, color: profile.color, code: profile.code ?? null, rankId: profile.rankId ?? null, isHost: true }],
      game: null,
      revealStep: -1,
      createdAt: Date.now(),
    });
  }

  static restore() {
    try {
      const d = JSON.parse(localStorage.getItem(STORAGE) || 'null');
      return d ? new OnlineHost(d) : null;
    } catch { return null; }
  }

  static hasSaved() { return !!localStorage.getItem(STORAGE); }
  static savedCode() { try { return JSON.parse(localStorage.getItem(STORAGE))?.code; } catch { return null; } }

  get code() { return this.data.code; }
  get state() { return this.#publicState(HOST_ID); }

  #save() { if (!this.closed) localStorage.setItem(STORAGE, JSON.stringify(this.data)); }

  // ───────────────────────── Verbindung ─────────────────────────
  async start() {
    const Peer = await loadPeer();
    this.#openPeer(Peer);
    this._hb = setInterval(() => this.#heartbeat(), 3000);
    this._vis = () => { if (document.visibilityState === 'visible' && this.peer?.disconnected && !this.peer.destroyed) this.peer.reconnect(); };
    document.addEventListener('visibilitychange', this._vis);
    this.#save();
  }

  #openPeer(Peer) {
    if (this.closed) return;
    this.peer?.destroy();
    const peer = new Peer(roomPeerId(this.code), peerOptions());
    this.peer = peer;
    peer.on('open', () => { this.#setStatus('online'); });
    peer.on('connection', (conn) => this.#accept(conn));
    peer.on('disconnected', () => {
      this.#setStatus('offline');
      setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 1500);
    });
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        // Code belegt: neuer Raum → anderen Code nehmen; bestehender Raum → kurz warten (alte Sitzung läuft ab)
        if (this.data.phase === 'lobby' && this.data.players.length === 1) this.data.code = randomCode();
        setTimeout(() => this.#openPeer(Peer), this.data.players.length === 1 ? 50 : 3000);
        this.notify('state');
        return;
      }
      if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
        this.#setStatus('offline');
        setTimeout(() => { if (!this.closed && (peer.destroyed || peer.disconnected)) this.#openPeer(Peer); }, 4000);
      }
    });
  }

  #setStatus(s) {
    if (this.status === s) return;
    this.status = s;
    this.notify('status');
  }

  #accept(conn) {
    let playerId = null;
    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'hello') { playerId = this.#hello(conn, msg); return; }
      if (!playerId) return;
      this.lastSeen.set(playerId, Date.now());
      this.#handle(playerId, msg, conn);
    });
    conn.on('close', () => {
      if (playerId && this.conns.get(playerId) === conn) {
        this.conns.delete(playerId);
        this.#playerLeftConnection(playerId);
      }
    });
    conn.on('error', () => {});
  }

  #hello(conn, msg) {
    const pid = String(msg.playerId || '').slice(0, 64);
    if (!pid || pid === HOST_ID) return null;
    const existing = this.data.players.find((p) => p.id === pid);
    if (!existing) {
      if (this.data.phase !== 'lobby') { this.#send(conn, { t: 'error', reason: 'started' }); return null; }
      if (this.data.players.length >= MAX_ONLINE_PLAYERS) { this.#send(conn, { t: 'error', reason: 'full' }); return null; }
      this.data.players.push({ id: pid, name: cleanName(msg.name), avatar: String(msg.avatar || '🙂').slice(0, 4), color: cleanColor(msg.color), ...cleanIdentity(msg) });
    } else if (this.data.phase === 'lobby') {
      Object.assign(existing, { name: cleanName(msg.name), avatar: String(msg.avatar || existing.avatar).slice(0, 4), color: cleanColor(msg.color), ...cleanIdentity(msg) });
    }
    const old = this.conns.get(pid);
    if (old && old !== conn) try { old.close(); } catch { /* ignore */ }
    this.conns.set(pid, conn);
    this.lastSeen.set(pid, Date.now());
    this.#changed();
    return pid;
  }

  #handle(pid, msg) {
    const g = this.data.game;
    switch (msg.t) {
      case 'ping': this.#send(this.conns.get(pid), { t: 'pong' }); break;
      case 'progress':
        if (g && msg.gameId === g.id && !g.finished[pid]) { g.progress[pid] = Math.min(QUESTIONS_PER_DUEL, Number(msg.answered) || 0); this.#changed(); }
        break;
      case 'submit':
        if (g && msg.gameId === g.id) this.#submit(pid, msg.answers);
        break;
      case 'leave': this.#removePlayer(pid); break;
    }
  }

  #heartbeat() {
    const now = Date.now();
    let changed = false;
    for (const [pid, conn] of this.conns) {
      if (now - (this.lastSeen.get(pid) ?? 0) > 12000) {
        try { conn.close(); } catch { /* ignore */ }
        this.conns.delete(pid);
        changed = true;
      }
    }
    if (changed) this.#changed();
  }

  #playerLeftConnection(pid) {
    // In der Lobby verschwinden getrennte Spieler nach kurzer Zeit, im Spiel bleiben sie (Wiederverbinden möglich)
    if (this.data.phase === 'lobby') {
      setTimeout(() => { if (!this.conns.has(pid) && this.data.phase === 'lobby') this.#removePlayer(pid); }, 15000);
    }
    this.#changed();
  }

  #removePlayer(pid) {
    if (pid === HOST_ID) return;
    this.data.players = this.data.players.filter((p) => p.id !== pid);
    const g = this.data.game;
    if (g) {
      g.participants = g.participants.filter((id) => id !== pid);
      this.#checkAllFinished();
    }
    const c = this.conns.get(pid);
    this.conns.delete(pid);
    try { c?.close(); } catch { /* ignore */ }
    this.#changed();
  }

  #send(conn, msg) {
    try { if (conn?.open) conn.send(msg); } catch { /* ignore */ }
  }

  #changed() {
    this.#save();
    for (const [pid, conn] of this.conns) this.#send(conn, { t: 'state', state: this.#publicState(pid) });
    this.notify('state');
  }

  // ───────────────────────── Öffentlicher Zustand ─────────────────────────
  #publicState(forId) {
    const d = this.data;
    const g = d.game;
    const open = d.phase === 'reveal';
    const participants = g ? g.participants : d.players.map((p) => p.id);
    return {
      code: d.code,
      phase: d.phase,
      settings: d.settings,
      hostName: d.players[0]?.name ?? 'Host',
      youId: forId,
      players: d.players.map((p) => ({
        ...p,
        connected: p.id === HOST_ID ? this.status === 'online' : this.conns.has(p.id),
        participating: participants.includes(p.id),
        answered: g ? (g.finished[p.id] ? QUESTIONS_PER_DUEL : g.progress[p.id] ?? 0) : 0,
        finished: !!g?.finished[p.id],
      })),
      game: g ? {
        id: g.id,
        participants: g.participants,
        questions: open ? g.questions : g.questions.map(({ correctIndex, answer, tolerance, fact, ...rest }) => rest),
        results: open ? Object.fromEntries(g.participants.map((id) => [id, g.answers[id]])) : null,
      } : null,
      revealStep: d.revealStep,
    };
  }

  // ───────────────────────── Aktionen (Host) ─────────────────────────
  updateSettings(patch) {
    if (this.data.phase !== 'lobby') return;
    this.data.settings = { ...this.data.settings, ...patch };
    if (patch.timeMode) this.data.settings.timeMode = TimeMode.normalize(patch.timeMode);
    this.#changed();
  }

  startGame() {
    if (this.data.phase !== 'lobby' || this.data.players.length < 2) return false;
    const questions = pickQuestions({ categories: this.data.settings.categories });
    this.data.game = {
      id: randomId(),
      questions,
      participants: this.data.players.map((p) => p.id),
      answers: {},
      progress: {},
      finished: {},
    };
    this.data.phase = 'playing';
    this.data.revealStep = -1;
    this.#changed();
    return true;
  }

  #submit(pid, rawAnswers) {
    const g = this.data.game;
    if (!g || g.finished[pid] || !g.participants.includes(pid) || !Array.isArray(rawAnswers)) return;
    const clean = rawAnswers.slice(0, QUESTIONS_PER_DUEL).map((a) => ({
      questionId: String(a?.questionId ?? ''),
      value: typeof a?.value === 'number' && Number.isFinite(a.value) ? a.value : null,
      timeMs: Number(a?.timeMs) || 0,
      timedOut: !!a?.timedOut,
    }));
    g.answers[pid] = scoreAnswers(g.questions, clean);
    g.finished[pid] = Date.now();
    g.progress[pid] = QUESTIONS_PER_DUEL;
    this.#checkAllFinished();
    this.#changed();
  }

  #checkAllFinished() {
    const g = this.data.game;
    if (this.data.phase === 'playing' && g && g.participants.length && g.participants.every((id) => g.finished[id])) {
      this.data.phase = 'reveal';
      this.data.revealStep = -1;
    }
  }

  /** Spieler, der nicht mehr zurückkommt, aus der laufenden Runde nehmen */
  dropPlayer(pid) { this.#removePlayer(pid); }

  revealTo(step) {
    if (this.data.phase !== 'reveal') return;
    this.data.revealStep = Math.max(-1, Math.min(QUESTIONS_PER_DUEL, step));
    this.#changed();
  }

  newRound() {
    this.data.phase = 'lobby';
    this.data.game = null;
    this.data.revealStep = -1;
    this.#changed();
  }

  // Host spielt selbst mit (gleiche Schnittstelle wie OnlineClient)
  submit(answers) { this.#submit(HOST_ID, answers); }
  reportProgress(n) {
    const g = this.data.game;
    if (g && !g.finished[HOST_ID]) { g.progress[HOST_ID] = n; this.#changed(); }
  }

  close() {
    this.closed = true;
    for (const conn of this.conns.values()) { this.#send(conn, { t: 'closed' }); }
    setTimeout(() => { try { this.peer?.destroy(); } catch { /* ignore */ } }, 300);
    clearInterval(this._hb);
    document.removeEventListener('visibilitychange', this._vis);
    localStorage.removeItem(STORAGE);
    this.notify('closed');
  }
}

function cleanName(n) {
  return String(n ?? '').trim().slice(0, 14) || 'Gast';
}
/** Freundescode & Rang (nur Anzeige) */
function cleanIdentity(msg) {
  return {
    code: /^[A-Z0-9]{6}$/.test(String(msg.code)) ? msg.code : null,
    rankId: /^[a-z]{2,16}$/.test(String(msg.rankId)) ? msg.rankId : null,
  };
}
function cleanColor(c) {
  return /^#[0-9a-fA-F]{6}$/.test(String(c)) ? c : '#6c4cff';
}
