/**
 * Backend-Schnittstelle
 * ------------------------------------------------------------
 * Die App spricht ausschließlich mit diesem Objekt. Für echtes Multiplayer
 * eine Klasse mit denselben Methoden schreiben (z. B. `RestDuelBackend`,
 * das `fetch('/api/matches')` nutzt) und hier austauschen.
 *
 * interface DuelBackend {
 *   getProfile(): Promise<Profile>
 *   updateProfile(patch): Promise<Profile>
 *   getSettings(): Promise<Settings>
 *   updateSettings(patch): Promise<Settings>
 *   listOpponents(): Promise<Player[]>
 *   createMatch({opponentId, timeMode}): Promise<DuelMatchView>
 *   getMatch(id): Promise<DuelMatchView|null>      // verbirgt Punkte bis beide fertig sind
 *   listMatches(): Promise<DuelMatchView[]>
 *   saveProgress(id, rawAnswers): Promise<void>
 *   submitAnswers(id, rawAnswers): Promise<DuelMatchView>   // Server bewertet
 *   markRevealed(id): Promise<DuelMatchView>
 *   getPlayerStats(): Promise<PlayerStats>
 *   getHeadToHeadRecords(): Promise<HeadToHeadRecord[]>
 *   getLeaderboard(scope, metric): Promise<LeaderboardEntry[]>
 * }
 */
import { MockDuelBackend } from './mockBackend.js';

export const backend = new MockDuelBackend();
