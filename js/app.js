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
import { LoginView, rememberTarget } from './views/login.js';
import { ProfileView } from './views/profile.js';
import { FriendsView, FriendAddView, FriendDetailView } from './views/friends.js';
import { DailyView } from './views/daily.js';
import { accounts } from './services/accounts.js';
import { presence } from './services/online/presence.js';
import { showLoginBonus } from './ui/notifications.js';

renderBackground(document.getElementById('sky'));

const settings = await backend.getSettings();
haptics.setEnabled(settings.haptics);

// ───────── Einloggen ─────────
const account = accounts.active();
if (!account) {
  rememberTarget(location.hash);
  if (!location.hash.startsWith('#/login')) history.replaceState(null, '', '#/login');
} else {
  if (location.hash.startsWith('#/login')) history.replaceState(null, '', '#/');
  presence.start(backend, account.code);
  // Täglicher Login-Bonus – vor dem ersten Bildschirm buchen, Hinweis kurz danach zeigen
  const firstBonus = await backend.claimLogin();
  setTimeout(() => showLoginBonus(firstBonus), 700);
  // … und erneut, falls die App über Nacht offen bleibt
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    const res = await backend.claimLogin();
    if (res) { window.dispatchEvent(new CustomEvent('kuizzler:progress')); showLoginBonus(res); }
  });
}

const guard = (view) => (el, ...args) => (accounts.active() ? view(el, ...args) : LoginView(el));

new Router(document.getElementById('app'), [
  [/^\/login$/, LoginView],
  [/^\/profile$/, ProfileView],
  [/^\/friends$/, FriendsView],
  [/^\/friends\/add\/(\w+)$/, FriendAddView],
  [/^\/friends\/(\w+)$/, FriendDetailView],
  [/^\/daily$/, DailyView],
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
].map(([re, view]) => [re, re.source === '^\\/login$' ? view : guard(view)])).start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
