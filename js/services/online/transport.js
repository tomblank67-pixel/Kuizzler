/**
 * Verbindungsschicht für den Online-Modus (Handy ↔ Handy).
 * Nutzt WebRTC über PeerJS: Der kostenlose PeerJS-Vermittlungsserver bringt
 * die Handys zusammen, die Spieldaten fließen danach direkt zwischen den Geräten.
 *
 * Eigener Vermittlungsserver (optional): localStorage 'kuizzler.peerServer' =
 *   {"host":"meinserver.de","port":443,"path":"/","secure":true}
 */
import { accounts } from '../accounts.js';

export const ROOM_PREFIX = 'kuizzler-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O, 1/I

export const roomPeerId = (code) => ROOM_PREFIX + code.toUpperCase();
export const normalizeCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
export const isValidCode = (s) => /^[A-Z0-9]{4}$/.test(normalizeCode(s));

export function randomCode() {
  const a = new Uint32Array(4);
  crypto.getRandomValues(a);
  return [...a].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
}

export function randomId() {
  return globalThis.crypto?.randomUUID?.() ?? `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Dauerhafte Geräte-Spieler-ID (für Wiederverbinden nach Sperrbildschirm/Reload) */
export function deviceId() {
  const acc = accounts.active();
  if (acc) return acc.id; // eingeloggt: Spieler-ID = Konto
  let id = localStorage.getItem('kuizzler.deviceId');
  if (!id) { id = randomId(); localStorage.setItem('kuizzler.deviceId', id); }
  return id;
}

export function peerOptions() {
  let custom = {};
  try { custom = JSON.parse(localStorage.getItem('kuizzler.peerServer') || '{}'); } catch { /* ignore */ }
  return {
    debug: 0,
    ...custom,
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    },
  };
}

let loading = null;
export function loadPeer() {
  if (window.Peer) return Promise.resolve(window.Peer);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/peerjs.min.js';
    s.onload = () => resolve(window.Peer);
    s.onerror = () => { loading = null; reject(new Error('PeerJS konnte nicht geladen werden')); };
    document.head.appendChild(s);
  });
  return loading;
}

/** Link zum direkten Beitreten (für QR-Code & Teilen) */
export function joinUrl(code) {
  const base = location.href.split('#')[0];
  return `${base}#/online/join/${code}`;
}
