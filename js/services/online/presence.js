/**
 * Presence – das Freundes-Netz ohne Server.
 * ------------------------------------------------------------
 * Solange Kuizzler offen ist, ist jedes Konto unter seinem Freundescode
 * erreichbar (Peer-ID „kuizzler-u-<CODE>“). Darüber laufen:
 *  • Freundschaftsanfragen & -bestätigungen
 *  • Profilkarten (Rang, Gehirnpunkte, Streaks, Tagesquiz-Ergebnis)
 *  • Online-Status („gerade online“)
 *  • Einladungen in Online-Räume
 * Ist ein Freund offline, wird es beim nächsten Mal erneut versucht.
 */
import { ViewModel } from '../../core/viewModel.js';
import { loadPeer, peerOptions } from './transport.js';

const PREFIX = 'kuizzler-u-v1-';
const ONLINE_WINDOW = 75_000;
const SYNC_EVERY = 45_000;

class Presence extends ViewModel {
  constructor() {
    super();
    this.peer = null;
    this.status = 'off'; // off | connecting | online | offline | conflict
    this.seen = new Map(); // code → ts
    this.backend = null;
    this.code = null;
  }

  async start(backend, code) {
    if (this.code === code && this.peer && !this.peer.destroyed) return;
    this.backend = backend;
    this.code = code;
    try {
      this.Peer = await loadPeer();
    } catch {
      this.#set('offline');
      return;
    }
    this.#open();
    clearInterval(this._iv);
    this._iv = setInterval(() => this.syncAll(), SYNC_EVERY);
    this._vis ??= () => {
      if (document.visibilityState !== 'visible') return;
      if (!this.peer || this.peer.destroyed) this.#open();
      else if (this.peer.disconnected) this.peer.reconnect();
      this.syncAll();
    };
    document.addEventListener('visibilitychange', this._vis);
  }

  stop() {
    clearInterval(this._iv);
    try { this.peer?.destroy(); } catch { /* ignore */ }
    this.peer = null;
    this.code = null;
    this.#set('off');
  }

  #set(s) {
    if (this.status === s) return;
    this.status = s;
    this.notify('status');
  }

  #open() {
    try { this.peer?.destroy(); } catch { /* ignore */ }
    this.#set('connecting');
    const peer = new this.Peer(PREFIX + this.code, peerOptions());
    this.peer = peer;
    peer.on('open', () => { this.#set('online'); this.syncAll(); });
    peer.on('connection', (conn) => this.#incoming(conn));
    peer.on('disconnected', () => { this.#set('offline'); setTimeout(() => !peer.destroyed && peer.disconnected && peer.reconnect(), 2000); });
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') { this.#set('conflict'); setTimeout(() => this.peer === peer && this.#open(), 15000); return; }
      if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
        this.#set('offline');
        setTimeout(() => { if (this.peer === peer && (peer.destroyed || peer.disconnected)) this.#open(); }, 5000);
      }
      // 'peer-unavailable' = Freund gerade offline → wird pro Verbindung per Timeout behandelt
    });
  }

  isOnline(code) {
    return Date.now() - (this.seen.get(code) ?? 0) < ONLINE_WINDOW;
  }

  #markSeen(code) {
    const was = this.isOnline(code);
    this.seen.set(code, Date.now());
    if (!was) this.notify('online', code);
  }

  async #incoming(conn) {
    conn.on('data', async (msg) => {
      if (!msg?.t || !msg.card?.code) return;
      const card = msg.card;
      this.#markSeen(card.code);
      const mine = await this.backend.getMyCard();
      switch (msg.t) {
        case 'card':
          await this.backend.updateCard(card);
          this.#reply(conn, { t: 'card', card: mine });
          this.notify('card', card);
          break;
        case 'friend-request': {
          const res = await this.backend.receiveFriendRequest(card);
          if (res === 'friend' || res === 'accepted') this.#reply(conn, { t: 'friend-accept', card: mine });
          else this.#reply(conn, { t: 'card', card: mine });
          if (res === 'incoming') this.notify('request', card);
          if (res === 'accepted') this.notify('accepted', card);
          break;
        }
        case 'friend-accept':
          await this.backend.friendAccepted(card);
          this.notify('accepted', card);
          this.#reply(conn, { t: 'card', card: mine });
          break;
        case 'friend-remove':
          await this.backend.removeFriend(card.code);
          break;
        case 'invite': {
          const f = await this.backend.getFriend(card.code);
          if (f?.status === 'friend' && /^[A-Z0-9]{4}$/.test(msg.roomCode)) this.notify('invite', { card, roomCode: msg.roomCode });
          break;
        }
      }
      setTimeout(() => { try { conn.close(); } catch { /* ignore */ } }, 1500);
    });
  }

  #reply(conn, msg) {
    try { if (conn.open) conn.send(msg); } catch { /* ignore */ }
  }

  /**
   * Nachricht an einen Freundescode senden. Antwort wird verarbeitet.
   * @returns {Promise<boolean>} erreicht?
   */
  send(code, msg) {
    return new Promise(async (resolve) => {
      if (!this.peer || this.peer.disconnected || this.peer.destroyed) { resolve(false); return; }
      const mine = await this.backend.getMyCard();
      let done = false;
      const finish = (ok) => { if (done) return; done = true; clearTimeout(timer); setTimeout(() => { try { conn.close(); } catch { /* ignore */ } }, 300); resolve(ok); };
      const conn = this.peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      const timer = setTimeout(() => finish(false), 7000);
      conn.on('open', () => conn.send({ ...msg, card: mine }));
      conn.on('data', async (reply) => {
        if (!reply?.card?.code) return;
        this.#markSeen(reply.card.code);
        if (reply.t === 'friend-accept') { await this.backend.friendAccepted(reply.card); this.notify('accepted', reply.card); }
        else await this.backend.updateCard(reply.card);
        this.notify('card', reply.card);
        finish(true);
      });
      conn.on('error', () => finish(false));
    });
  }

  /** Alle Freunde anpingen, offene Anfragen erneut senden */
  async syncAll() {
    if (this.status !== 'online' || !this.backend) return;
    const friends = await this.backend.getFriends();
    await Promise.all(friends.map((f) => {
      if (f.status === 'friend') return this.send(f.code, { t: 'card' });
      if (f.status === 'outgoing') return this.send(f.code, { t: 'friend-request' });
      return null;
    }));
    this.notify('synced');
  }

  async requestFriend(code, card = null) {
    const res = await this.backend.requestFriend(code, card);
    if (res === 'accepted') await this.send(code, { t: 'friend-accept' });
    else if (res === 'outgoing') await this.send(code, { t: 'friend-request' });
    return res;
  }

  async acceptFriend(code) {
    await this.backend.acceptFriend(code);
    return this.send(code, { t: 'friend-accept' });
  }

  async removeFriend(code) {
    await this.backend.removeFriend(code);
    this.send(code, { t: 'friend-remove' });
  }

  invite(code, roomCode) {
    return this.send(code, { t: 'invite', roomCode });
  }
}

export const presence = new Presence();
