/**
 * Fortschritt: Gehirnpunkte 🧠, Ränge, Login-Streaks, Tagesquiz-Streak, Missionen.
 * Reine Funktionen auf `state.progress` – gespeichert wird im Backend.
 */

export const RANKS = [
  { id: 'zelle', name: 'Gehirnzelle', icon: '🫧', min: 0, color: '#94a3b8' },
  { id: 'neuron', name: 'Neuron', icon: '⚡', min: 300, color: '#38bdf8' },
  { id: 'denker', name: 'Denker', icon: '🤔', min: 800, color: '#22c55e' },
  { id: 'schlaumeier', name: 'Schlaumeier', icon: '🤓', min: 1800, color: '#a3e635' },
  { id: 'professor', name: 'Professor', icon: '🎓', min: 3500, color: '#f59e0b' },
  { id: 'genie', name: 'Genie', icon: '💡', min: 6000, color: '#f97316' },
  { id: 'mastermind', name: 'Mastermind', icon: '🧠', min: 10000, color: '#ec4899' },
  { id: 'legende', name: 'Kuizzler-Legende', icon: '👑', min: 16000, color: '#8b5cf6' },
];

export function rankFor(bp = 0) {
  let i = 0;
  while (i + 1 < RANKS.length && bp >= RANKS[i + 1].min) i++;
  const rank = RANKS[i];
  const next = RANKS[i + 1] ?? null;
  const progress = next ? (bp - rank.min) / (next.min - rank.min) : 1;
  return { rank, next, progress, toNext: next ? next.min - bp : 0, index: i };
}

export const rankById = (id) => RANKS.find((r) => r.id === id) ?? RANKS[0];

export const defaultProgress = () => ({
  bp: 0,
  ledger: [],
  loginDays: [],
  bestLoginStreak: 0,
  daily: {},          // dateKey → { score, correct, total, bp, answers, finishedAt }
  dailyProgress: {},  // dateKey → rohe Antworten (falls unterbrochen)
  bestDailyStreak: 0,
  missions: null,     // { date, items: [{id, progress, done}], bonus }
  peers: {},          // Freundescode → Bilanz aus Online-Spielen
  onlineGames: [],    // bereits gewertete Online-Runden (IDs)
});

// ───────────────────────── Datum ─────────────────────────
export function dateKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function addDays(key, delta) {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + delta));
}
export function prettyDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Aufeinanderfolgende Tage bis heute (oder bis gestern, falls heute noch nicht) */
export function streakOf(days, today = dateKey()) {
  const set = new Set(days);
  let cursor = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(cursor)) { n++; cursor = addDays(cursor, -1); }
  return n;
}

// ───────────────────────── Zufall mit Startwert (für Tagesinhalte) ─────────────────────────
export function seededRandom(seedText) {
  let h = 1779033703 ^ seedText.length;
  for (let i = 0; i < seedText.length; i++) {
    h = Math.imul(h ^ seedText.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function seededShuffle(arr, rnd) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ───────────────────────── Gehirnpunkte ─────────────────────────
/** Vergibt Punkte und meldet einen Rangaufstieg zurück. */
export function award(progress, amount, reason, icon = '🧠') {
  amount = Math.max(0, Math.round(amount));
  if (!amount) return null;
  const before = rankFor(progress.bp).rank;
  progress.bp += amount;
  progress.ledger.unshift({ ts: Date.now(), amount, reason, icon });
  progress.ledger.length = Math.min(progress.ledger.length, 60);
  const after = rankFor(progress.bp).rank;
  return { amount, reason, icon, rankUp: after.id !== before.id ? after : null };
}

export function bpSince(progress, days) {
  const since = Date.now() - days * 86400000;
  return progress.ledger.filter((e) => e.ts >= since).reduce((s, e) => s + e.amount, 0);
}

// ───────────────────────── Login ─────────────────────────
export function loginBonusFor(streak) {
  return Math.min(10 + 5 * (streak - 1), 60);
}

/** Tagesbesuch eintragen. Gibt beim ersten Besuch des Tages den Bonus zurück. */
export function claimLogin(progress) {
  const today = dateKey();
  if (progress.loginDays.includes(today)) return null;
  progress.loginDays.push(today);
  progress.loginDays = progress.loginDays.slice(-400);
  const streak = streakOf(progress.loginDays, today);
  progress.bestLoginStreak = Math.max(progress.bestLoginStreak, streak);
  const bonus = loginBonusFor(streak);
  const reward = award(progress, bonus, streak > 1 ? `Login-Streak: Tag ${streak}` : 'Täglicher Login', '🔥');
  return { streak, bonus, reward };
}

export const loginStreak = (progress) => streakOf(progress.loginDays);
export const dailyStreak = (progress) => streakOf(Object.keys(progress.daily));

// ───────────────────────── Missionen ─────────────────────────
const ALL = ['duel_finished', 'online_finished', 'daily_finished'];
export const MISSION_TEMPLATES = [
  { id: 'duels2', icon: '⚔️', text: 'Spiele 2 Duelle', events: ['duel_finished'], target: 2, value: () => 1 },
  { id: 'win1', icon: '🏆', text: 'Gewinne ein Duell oder Online-Spiel', events: ['duel_finished', 'online_finished'], target: 1, value: (d) => (d.won ? 1 : 0) },
  { id: 'correct15', icon: '✅', text: 'Beantworte 15 Fragen richtig', events: ALL, target: 15, value: (d) => d.correct ?? 0 },
  { id: 'correct25', icon: '🎯', text: 'Beantworte 25 Fragen richtig', events: ALL, target: 25, value: (d) => d.correct ?? 0 },
  { id: 'est3', icon: '📏', text: 'Lande 3 Schätz-Treffer (≥ 70 Punkte)', events: ALL, target: 3, value: (d) => d.estHits ?? 0 },
  { id: 'points700', icon: '🚀', text: 'Hol 700+ Punkte in einem Spiel', events: ALL, target: 1, value: (d) => (d.points >= 700 ? 1 : 0) },
  { id: 'perfect6', icon: '🧠', text: '6 richtige Antworten in einem Spiel', events: ALL, target: 1, value: (d) => ((d.correct ?? 0) >= 6 ? 1 : 0) },
  { id: 'online1', icon: '🌐', text: 'Spiele eine Online-Runde mit Freunden', events: ['online_finished'], target: 1, value: () => 1 },
  { id: 'party1', icon: '🎉', text: 'Spiele eine Party-Runde', events: ['party_finished'], target: 1, value: () => 1 },
  { id: 'daily', icon: '📅', text: 'Spiele das Tagesquiz', events: ['daily_finished'], target: 1, value: () => 1 },
  { id: 'games3', icon: '🎮', text: 'Spiele 3 Runden (egal welcher Modus)', events: [...ALL, 'party_finished'], target: 3, value: () => 1 },
];
export const MISSION_REWARD = 50;
export const MISSION_BONUS = 75;

/** Heute für alle gleich: 3 Missionen per Datums-Startwert */
export function missionsForDay(key) {
  const rnd = seededRandom(`kuizzler-missions-${key}`);
  return seededShuffle(MISSION_TEMPLATES, rnd).slice(0, 3);
}

export function ensureMissions(progress) {
  const today = dateKey();
  if (progress.missions?.date !== today) {
    progress.missions = { date: today, items: missionsForDay(today).map((t) => ({ id: t.id, progress: 0, done: false })), bonus: false };
  }
  return progress.missions;
}

export function missionView(progress) {
  const m = ensureMissions(progress);
  return {
    ...m,
    items: m.items.map((it) => {
      const t = MISSION_TEMPLATES.find((x) => x.id === it.id);
      return { ...it, icon: t.icon, text: t.text, target: t.target };
    }),
  };
}

/** Ereignis verbuchen → erfüllte Missionen geben automatisch Punkte */
export function track(progress, event, data = {}) {
  const m = ensureMissions(progress);
  const rewards = [];
  for (const it of m.items) {
    const t = MISSION_TEMPLATES.find((x) => x.id === it.id);
    if (!t || it.done || !t.events.includes(event)) continue;
    it.progress = Math.min(t.target, it.progress + t.value(data));
    if (it.progress >= t.target) {
      it.done = true;
      rewards.push(award(progress, MISSION_REWARD, `Mission: ${t.text}`, '🎯'));
    }
  }
  if (!m.bonus && m.items.every((i) => i.done)) {
    m.bonus = true;
    rewards.push(award(progress, MISSION_BONUS, 'Alle Tagesmissionen geschafft!', '🌟'));
  }
  return rewards.filter(Boolean);
}

// ───────────────────────── Bilanz gegen echte Mitspieler ─────────────────────────
export function recordPeer(progress, peer, outcome, gameId) {
  const p = progress.peers[peer.code] ?? { code: peer.code, wins: 0, losses: 0, draws: 0, games: 0, streak: null, last: null };
  Object.assign(p, { name: peer.name, avatar: peer.avatar, color: peer.color });
  p.games++;
  p[outcome === 'win' ? 'wins' : outcome === 'loss' ? 'losses' : 'draws']++;
  p.streak = p.streak?.type === outcome ? { type: outcome, count: p.streak.count + 1 } : { type: outcome, count: 1 };
  p.last = { ts: Date.now(), outcome, gameId };
  progress.peers[peer.code] = p;
}
