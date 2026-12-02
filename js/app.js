import { Router } from './core/router.js';
import { renderBackground } from './ui/background.js';
import { backend } from './services/backend.js';
import { haptics } from './services/haptics.js';
import { HomeView } from './views/home.js';
import { DuelSetupView } from './views/setup.js';
import { DuelPlayView } from './views/play.js';
import { WaitView } from './views/wait.js';
import { RevealView } from './views/reveal.js';
import { LeaderboardView } from './views/leaderboard.js';
import { StatsView, HeadToHeadDetailView } from './views/stats.js';
import { SettingsView } from './views/settings.js';
import { PartySetupView, PartyPlayView, PartyRevealView } from './views/party.js';
import { OnlineMenuView, OnlineJoinView, OnlineRoomView } from './views/online.js';

renderBackground(document.getElementById('sky'));

const settings = await backend.getSettings();
haptics.setEnabled(settings.haptics);

new Router(document.getElementById('app'), [
  [/^\/$/, HomeView],
  [/^\/setup$/, DuelSetupView],
  [/^\/play\/([\w-]+)$/, DuelPlayView],
  [/^\/wait\/([\w-]+)$/, WaitView],
  [/^\/reveal\/([\w-]+)$/, RevealView],
  [/^\/leaderboard$/, LeaderboardView],
  [/^\/stats$/, StatsView],
  [/^\/stats\/([\w-]+)$/, HeadToHeadDetailView],
  [/^\/settings$/, SettingsView],
  [/^\/party$/, PartySetupView],
  [/^\/party\/([\w-]+)$/, PartyPlayView],
  [/^\/party\/([\w-]+)\/reveal$/, PartyRevealView],
  [/^\/online$/, OnlineMenuView],
  [/^\/online\/join\/(\w+)$/, OnlineJoinView],
  [/^\/online\/room$/, OnlineRoomView],
]).start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
