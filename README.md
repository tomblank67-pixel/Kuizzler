# 🕹️ Kuizzler

Quiz-Duelle mit Allgemeinwissen & Schätzfragen – als installierbare Web-App (PWA) fürs iPhone.

**Spielen:** https://tomblank67-pixel.github.io/Kuizzler/
Auf dem iPhone in Safari öffnen → **Teilen** → **„Zum Home-Bildschirm“**. Danach startet Kuizzler im Vollbild wie eine App und funktioniert auch offline.

## Features
- **Duell (10 Fragen):** 6–7 Multiple-Choice + 3–4 Schätzfragen (Slider, „näher dran = mehr Punkte“), zufällig aus 41 Fragen, kürzlich gespielte kommen seltener.
- **Geheimes Punktesystem:** Während des Spiels werden weder eigene noch gegnerische Punkte angezeigt. Das (Mock-)Backend liefert Punkte, Lösungen und Gegnerantworten erst, wenn beide fertig sind.
- **Party-Modus (Pass & Play):** 2–6 Spieler an einem Handy. Alle spielen nacheinander dieselben 10 Fragen, dazwischen ein Übergabe-Screen („Gib das Handy an …“, nicht spicken!). Danach gemeinsame Spannungs-Auswertung mit einem Balken pro Spieler und Endrangliste. Unterbrochene Partys lassen sich vom Startbildschirm fortsetzen.
- **Simulierte Gegner:** Bots mit unterschiedlicher Spielstärke – haben entweder schon gespielt oder werden zeitversetzt fertig.
- **Spannungs-Reveal:** Zwei Balken wachsen Frage für Frage, mit Lösung, Antworten beider Spieler, Überhol-Momenten, Krone für den Führenden und Sieger-Animation.
- **Zeit-Modus:** Entspannt, 10/15/20/30/60 s oder eigener Wert (5–120 s); Countdown-Ring + nervöser Automat bei Zeitdruck.
- **Ranglisten:** Global / Freunde / Woche × Punkte / Siegquote / Schätz-Meister.
- **Head-to-Head-Bilanz:** „3 Siege – 1 Niederlage gegen Max“, letztes Duell, Ø-Punkte, Serien, Duell-Historie.
- **Maskottchen „Kuizzi“:** Arcade-Automat mit 7 Stimmungen (idle, happy, thinking, nervous, celebrate, sad, wow).
- **Haptik:** `navigator.vibrate` (Android) bzw. iOS-18-Switch-Haptik in Safari.

## Projektstruktur (MVVM)
```
index.html, manifest.webmanifest, sw.js   App-Shell, PWA-Manifest, Offline-Cache
css/app.css                               Komplettes Styling + Animationen
js/app.js                                 Einstieg, Routen
js/core/        router.js, viewModel.js (Observable-Basis), dom.js (Helfer)
js/models/      models.js  → Question, DuelMatch, PlayerStats, TimeMode, HeadToHeadRecord
js/data/        questions.js (41 Fragen), players.js (Mock-Gegner)
js/services/    backend.js (Schnittstelle) · mockBackend.js (simulierter Server)
                scoring.js · bot.js · stats.js · storage.js · haptics.js
js/viewmodels/  duelPlay, reveal, partyReveal, home, stats/leaderboard
js/views/       home, setup, play, wait, reveal, party (Setup/Übergabe/Auswertung), stats (+H2H-Detail), leaderboard, settings
js/ui/          mascot.js, background.js (Himmel/Wolken/Erde), components.js
```

## Echtes Multiplayer anbinden
Alle Views sprechen nur mit `js/services/backend.js`. Eine Klasse mit denselben Methoden
(`createMatch`, `getMatch`, `submitAnswers`, `markRevealed`, `getLeaderboard`, …) gegen eine echte API
schreiben und dort austauschen. `DuelMatch` speichert Antworten bereits pro Spieler-ID.

## Lokal starten
```
python3 -m http.server 8000
# → http://localhost:8000
```
