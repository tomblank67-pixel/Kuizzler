/**
 * OnlineClient – Mitspieler-Handy. Verbindet sich mit dem Host-Handy,
 * bekommt den Raum-Zustand und schickt Fortschritt & Antworten.
 * Wiederverbinden nach Sperrbildschirm / Funkloch passiert automatisch.
 */
import { ViewModel } from '../../core/viewModel.js';
import { loadPeer, peerOptions, roomPeerId, deviceId, normalizeCode } from './transport.js';

const STORAGE = 'kuizzler.online.client';

export class OnlineClient extends ViewModel {
  constructor({ code, profile }) {
    super();
    this.isHost = false;
    this.code = normalizeCode(code);
    this.profile = profile;
    this.myId = deviceId();
    this.state = null;
    this.status = 'connecting'; // connecting | connected | reconnecting | notfound | rejected | closed
    this.reason = null;
    this.everConnected = false;
    this.peer = null;
    this.conn = null;
    this.lastPong = 0;
    this.closed = false;
  }

  static restore(profile) {
    try {
      const d = JSON.parse(localStorage.getItem(STORAGE) || 'null');
      return d?.code ? new OnlineClient({ code: d.code, profile }) : null;
    } catch { return null; }
  }
  static savedCode() { try { return JSON.parse(localStorage.getItem(STORAGE))?.code; } catch { return null; } }

  async start() {
    localStorage.setItem(STORAGE, JSON.stringify({ code: this.code }));
    const Peer = await loadPeer();
    this.Peer = Peer;
    this.#openPeer();
    this._hb = setInterval(() => this.#heartbeat(), 3000);
    this._vis = () => { if (document.visibilityState === 'visible') this.#ensureConnected(); };
    document.addEventListener('visibilitychange', this._vis);
  }

  #openPeer() {
    if (this.closed) return;
    try { this.peer?.destroy(); } catch { /* ignore */ }
    const peer = new this.Peer(undefined, peerOptions());
    this.peer = peer;
    peer.on('open', () => this.#connectRoom());
    peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => !peer.destroyed && peer.disconnected && peer.reconnect(), 1000); });
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') {
        // Raum (noch) nicht erreichbar
        if (!this.everConnected) { this.#setStatus('notfound'); }
        else this.#setStatus('reconnecting');
        this.#retrySoon(3000);
        return;
      }
      if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected'].includes(err.type)) {
        this.#setStatus(this.everConnected ? 'reconnecting' : 'connecting');
        setTimeout(() => { if (!this.closed && (peer.destroyed || peer.disconnected)) this.#openPeer(); }, 3000);
      }
    });
  }

  #connectRoom() {
    if (this.closed || !this.peer || this.peer.disconnected) return;
    try { this.conn?.close(); } catch { /* ignore */ }
    const conn = this.peer.connect(roomPeerId(this.code), { reliable: true, serialization: 'json' });
    this.conn = conn;
    conn.on('open', () => {
      this.lastPong = Date.now();
      this.#send({ t: 'hello', playerId: this.myId, name: this.profile.name, avatar: this.profile.avatar, color: this.profile.color, code: this.profile.code, rankId: this.profile.rankId });
    });
    conn.on('data', (msg) => this.#onMessage(msg));
    conn.on('close', () => {
      if (this.conn !== conn || this.closed || this.status === 'rejected') return;
      this.#setStatus('reconnecting');
      this.#retrySoon(1500);
    });
    conn.on('error', () => {});
  }

  #retrySoon(ms) {
    clearTimeout(this._retry);
    this._retry = setTimeout(() => this.#ensureConnected(), ms);
  }

  #ensureConnected() {
    if (this.closed || this.status === 'rejected') return;
    if (this.conn?.open && Date.now() - this.lastPong < 9000) return;
    if (!this.peer || this.peer.destroyed) this.#openPeer();
    else if (this.peer.disconnected) this.peer.reconnect();
    else this.#connectRoom();
  }

  #heartbeat() {
    if (this.closed) return;
    if (this.conn?.open) {
      this.#send({ t: 'ping' });
      if (Date.now() - this.lastPong > 10000) { try { this.conn.close(); } catch { /* ignore */ } this.#setStatus('reconnecting'); this.#retrySoon(200); }
    } else if (this.status !== 'rejected' && this.status !== 'closed') {
      this.#ensureConnected();
    }
  }

  #onMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    this.lastPong = Date.now();
    switch (msg.t) {
      case 'state': {
        const first = !this.everConnected;
        this.everConnected = true;
        this.state = msg.state;
        this.#setStatus('connected', true);
        this.#flushPending();
        this.notify(first ? 'joined' : 'state');
        break;
      }
      case 'error':
        this.reason = msg.reason;
        this.#setStatus('rejected');
        localStorage.removeItem(STORAGE);
        break;
      case 'closed':
        this.#setStatus('closed');
        this.#cleanup();
        break;
    }
  }

  #setStatus(s, silent = false) {
    if (this.status === s) return;
    this.status = s;
    if (!silent) this.notify('status');
  }

  #send(msg) {
    try { if (this.conn?.open) { this.conn.send(msg); return true; } } catch { /* ignore */ }
    return false;
  }

  // ───────────────────────── Spielaktionen ─────────────────────────
  reportProgress(n) {
    this.#send({ t: 'progress', gameId: this.state?.game?.id, answered: n });
  }

  submit(answers) {
    const gameId = this.state?.game?.id;
    localStorage.setItem(`kuizzler.online.pending`, JSON.stringify({ gameId, answers }));
    this.#flushPending();
  }

  /** Abgabe so lange erneut senden, bis der Host sie bestätigt hat (finished = true) */
  #flushPending() {
    let p;
    try { p = JSON.parse(localStorage.getItem('kuizzler.online.pending') || 'null'); } catch { p = null; }
    if (!p) return;
    const me = this.state?.players?.find((x) => x.id === this.myId);
    if (!this.state?.game || this.state.game.id !== p.gameId || me?.finished) {
      localStorage.removeItem('kuizzler.online.pending');
      return;
    }
    this.#send({ t: 'submit', gameId: p.gameId, answers: p.answers });
  }

  leave() {
    this.#send({ t: 'leave' });
    this.#cleanup();
    this.notify('closed');
  }

  #cleanup() {
    this.closed = true;
    clearInterval(this._hb);
    clearTimeout(this._retry);
    document.removeEventListener('visibilitychange', this._vis);
    localStorage.removeItem(STORAGE);
    setTimeout(() => { try { this.peer?.destroy(); } catch { /* ignore */ } }, 300);
  }
}
