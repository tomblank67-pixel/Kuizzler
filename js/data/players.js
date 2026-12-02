/**
 * Mock-Spieler. `skill` (0–1) steuert den simulierten Gegner-Bot,
 * `base` sind „globale“ Statistiken für die Ranglisten.
 */
export const OPPONENTS = [
  { id: 'max', name: 'Max', avatar: '🦊', color: '#ff8a3d', skill: 0.62, isFriend: true, isBot: true,
    tagline: 'Schätzt gern mal mutig daneben',
    base: { totalPoints: 118420, duels: 212, wins: 121, estimateAccuracy: 0.61, weekly: { points: 6310, duels: 11, wins: 6 } } },
  { id: 'lena', name: 'Lena', avatar: '🐼', color: '#2fb4ff', skill: 0.74, isFriend: true, isBot: true,
    tagline: 'Geografie-Ass',
    base: { totalPoints: 151200, duels: 241, wins: 157, estimateAccuracy: 0.72, weekly: { points: 8120, duels: 13, wins: 9 } } },
  { id: 'jonas', name: 'Jonas', avatar: '🐻', color: '#a0703c', skill: 0.5, isFriend: true, isBot: true,
    tagline: 'Spielt nur nach Bauchgefühl',
    base: { totalPoints: 64300, duels: 133, wins: 54, estimateAccuracy: 0.55, weekly: { points: 2950, duels: 6, wins: 2 } } },
  { id: 'sophie', name: 'Sophie', avatar: '🦉', color: '#8b5cf6', skill: 0.83, isFriend: true, isBot: true,
    tagline: 'Die wandelnde Enzyklopädie',
    base: { totalPoints: 198750, duels: 287, wins: 214, estimateAccuracy: 0.81, weekly: { points: 9540, duels: 14, wins: 11 } } },
  { id: 'emre', name: 'Emre', avatar: '🐯', color: '#f43f5e', skill: 0.67, isFriend: true, isBot: true,
    tagline: 'Schätz-Meister in Ausbildung',
    base: { totalPoints: 97300, duels: 174, wins: 98, estimateAccuracy: 0.78, weekly: { points: 5430, duels: 9, wins: 5 } } },
  { id: 'mia', name: 'Mia', avatar: '🐙', color: '#ec4899', skill: 0.58, isFriend: false, isBot: true,
    tagline: 'Acht Arme, viele Antworten',
    base: { totalPoints: 72100, duels: 141, wins: 70, estimateAccuracy: 0.6, weekly: { points: 4210, duels: 8, wins: 4 } } },
  { id: 'quizqueen', name: 'QuizQueen', avatar: '👑', color: '#eab308', skill: 0.9, isFriend: false, isBot: true,
    tagline: 'Thront auf Platz 1',
    base: { totalPoints: 254900, duels: 352, wins: 291, estimateAccuracy: 0.84, weekly: { points: 10880, duels: 16, wins: 14 } } },
  { id: 'brainiac', name: 'Brainiac42', avatar: '🧠', color: '#14b8a6', skill: 0.8, isFriend: false, isBot: true,
    tagline: 'Die Antwort ist immer 42',
    base: { totalPoints: 176400, duels: 266, wins: 182, estimateAccuracy: 0.88, weekly: { points: 7020, duels: 10, wins: 7 } } },
  { id: 'tim', name: 'Tim', avatar: '🐸', color: '#22c55e', skill: 0.45, isFriend: false, isBot: true,
    tagline: 'Quakt bei jeder Frage',
    base: { totalPoints: 41800, duels: 97, wins: 38, estimateAccuracy: 0.5, weekly: { points: 3480, duels: 7, wins: 3 } } },
  { id: 'hanna', name: 'Hanna', avatar: '🦄', color: '#d946ef', skill: 0.7, isFriend: false, isBot: true,
    tagline: 'Glänzt bei Kunst & Musik',
    base: { totalPoints: 110900, duels: 188, wins: 109, estimateAccuracy: 0.67, weekly: { points: 6650, duels: 10, wins: 6 } } },
];

export const opponentById = (id) => OPPONENTS.find((o) => o.id === id) ?? null;

export const PLAYER_AVATARS = ['🕹️', '🚀', '🐱', '🐶', '🦁', '🐧', '🌟', '🎯', '🍕', '🎸'];
