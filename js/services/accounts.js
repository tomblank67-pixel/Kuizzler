/**
 * Konten auf diesem Gerät („Einloggen“).
 * ------------------------------------------------------------
 * Mehrere Personen können sich auf einem Handy ein eigenes Konto anlegen
 * (Name, Avatar, optionale 4-stellige PIN). Jedes Konto hat seinen eigenen
 * Speicherbereich (Duelle, Gehirnpunkte, Freunde …) und einen öffentlichen
 * Freundescode, über den andere es finden.
 *
 * Ohne Server leben Konten auf dem Gerät – per Backup-Datei lassen sie sich
 * auf ein neues Handy umziehen.
 */
const LIST = 'kuizzler.accounts';
const ACTIVE = 'kuizzler.activeAccount';
const LEGACY_DATA = 'kuizzler.v1';
const LEGACY_SEEN = 'kuizzler.seenQuestions';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ACCOUNT_COLORS = ['#6c4cff', '#ff8a3d', '#22c55e', '#ec4899', '#2fb4ff', '#eab308', '#14b8a6', '#f43f5e'];

const uuid = () => globalThis.crypto?.randomUUID?.() ?? `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

function newFriendCode() {
  const a = new Uint32Array(6);
  crypto.getRandomValues(a);
  return [...a].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
}

/** Freundescode hübsch: K7M2QX → K7M-2QX */
export const formatCode = (c) => (c ? `${c.slice(0, 3)}-${c.slice(3)}` : '');
export const normalizeFriendCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
export const isValidFriendCode = (s) => /^[A-Z0-9]{6}$/.test(normalizeFriendCode(s));

async function hashPin(pin, salt) {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  if (crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback (unsicherer Kontext): einfacher Hash – reicht als „Kinderschloss“
  let h = 0;
  for (const b of data) h = (h * 31 + b) | 0;
  return `x${h}`;
}

const read = () => { try { return JSON.parse(localStorage.getItem(LIST) || '[]'); } catch { return []; } };
const write = (list) => localStorage.setItem(LIST, JSON.stringify(list));

export const accounts = {
  list() { return read(); },

  active() {
    const id = localStorage.getItem(ACTIVE);
    return read().find((a) => a.id === id) ?? null;
  },

  /** Speicher-Schlüssel des aktiven Kontos */
  storageKey(base) {
    const id = localStorage.getItem(ACTIVE);
    return id ? `${base}.acc.${id}` : `${base}.guest`;
  },

  async create({ name, avatar, color, pin }) {
    const list = read();
    const id = uuid();
    let code = newFriendCode();
    while (list.some((a) => a.code === code)) code = newFriendCode();
    const account = {
      id,
      code,
      name: String(name).trim().slice(0, 14) || 'Spieler',
      avatar: avatar || '🕹️',
      color: color || ACCOUNT_COLORS[list.length % ACCOUNT_COLORS.length],
      pinHash: pin ? await hashPin(pin, id) : null,
      createdAt: Date.now(),
    };
    // Erstes Konto übernimmt die bisherigen Daten (aus der Zeit vor Konten)
    if (list.length === 0) {
      const legacy = localStorage.getItem(LEGACY_DATA);
      if (legacy) localStorage.setItem(`${LEGACY_DATA}.acc.${id}`, legacy);
      const seen = localStorage.getItem(LEGACY_SEEN);
      if (seen) localStorage.setItem(`${LEGACY_SEEN}.acc.${id}`, seen);
    }
    list.push(account);
    write(list);
    localStorage.setItem(ACTIVE, id);
    return account;
  },

  async verifyPin(account, pin) {
    if (!account.pinHash) return true;
    return (await hashPin(pin, account.id)) === account.pinHash;
  },

  async setPin(id, pin) {
    const list = read();
    const a = list.find((x) => x.id === id);
    if (!a) return;
    a.pinHash = pin ? await hashPin(pin, id) : null;
    write(list);
  },

  login(id) { localStorage.setItem(ACTIVE, id); },
  logout() { localStorage.removeItem(ACTIVE); },

  update(id, patch) {
    const list = read();
    const a = list.find((x) => x.id === id);
    if (!a) return null;
    for (const k of ['name', 'avatar', 'color']) if (patch[k] !== undefined) a[k] = patch[k];
    write(list);
    return a;
  },

  remove(id) {
    write(read().filter((a) => a.id !== id));
    for (const k of Object.keys(localStorage)) if (k.endsWith(`.acc.${id}`)) localStorage.removeItem(k);
    if (localStorage.getItem(ACTIVE) === id) localStorage.removeItem(ACTIVE);
  },

  /** Backup als JSON (Konto + alle Daten) */
  exportBackup(id) {
    const account = read().find((a) => a.id === id);
    const data = {};
    for (const k of Object.keys(localStorage)) {
      if (k.endsWith(`.acc.${id}`)) data[k.slice(0, -`.acc.${id}`.length)] = localStorage.getItem(k);
    }
    return JSON.stringify({ kuizzlerBackup: 1, exportedAt: Date.now(), account, data });
  },

  importBackup(json) {
    const b = JSON.parse(json);
    if (b?.kuizzlerBackup !== 1 || !b.account?.id || !b.account?.code) throw new Error('Keine gültige Kuizzler-Sicherung');
    const list = read().filter((a) => a.id !== b.account.id);
    list.push(b.account);
    write(list);
    for (const [base, value] of Object.entries(b.data ?? {})) localStorage.setItem(`${base}.acc.${b.account.id}`, value);
    localStorage.setItem(ACTIVE, b.account.id);
    return b.account;
  },
};
