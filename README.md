# 🕹️ Kuizzler

Quiz-Duelle mit Allgemeinwissen & Schätzfragen – als installierbare Web-App (PWA) fürs iPhone.

**Spielen:** https://tomblank67-pixel.github.io/Kuizzler/
Auf dem iPhone in Safari öffnen → **Teilen** → **„Zum Home-Bildschirm“**. Danach startet Kuizzler im Vollbild wie eine App und funktioniert auch offline.

## Features
- **Konten & Login:** Mehrere Konten pro Gerät (Name, Avatar, Farbe, optionale PIN), Abmelden/Wechseln, Backup-Datei zum Umziehen auf ein neues Handy.
- **Gehirnpunkte 🧠 & Ränge:** Gehirnzelle → Neuron → Denker → Schlaumeier → Professor → Genie → Mastermind → Kuizzler-Legende. Punkte für Login, Tagesquiz, Missionen, Duelle, Online- und Party-Runden; Rangaufstieg mit Feier-Animation.
- **Streaks & Login-Kalender:** Täglicher Login-Bonus (10–60 🧠, steigt mit der Serie), Login- und Tagesquiz-Streaks, 5-Wochen-Kalender im Profil.
- **Tagesquiz:** Jeden Tag 10 neue Zufallsfragen – für alle gleich (Startwert = Datum), ein Versuch, Emoji-Ergebnis zum Teilen, Vergleich mit Freunden.
- **Tagesmissionen:** 3 tägliche Aufgaben (z. B. „Lande 3 Schätz-Treffer“) mit je +50 🧠 und Bonus für alle drei.
- **Freunde:** Freundescode/QR/Link, Anfragen annehmen, Online-Status, Profil-Abgleich (Rang, Punkte, Streaks, Tagesquiz), Bilanz „Siege – Niederlagen“ aus gemeinsamen Online-Runden, Einladungen in Online-Räume, Freundes-Rangliste.
- **Online mit Freunden (jeder am eigenen Handy):** Einer erstellt einen Raum (4-stelliger Code + QR-Code), bis zu 8 Spieler treten bei. Alle spielen gleichzeitig dieselben 10 Fragen, sehen live, wer wie weit ist, und die Auswertung läuft auf allen Handys synchron – der Host schaltet weiter. Verbindung per WebRTC (PeerJS): kein eigener Server und kein Konto nötig, automatisches Wiederverbinden nach Sperrbildschirm.
- **Kategorien:** 10 Kategorien (Geografie, Geschichte, Wissenschaft & Technik, Natur & Tiere, Film/Musik/Kunst, Sport & Spiele, Essen & Trinken, Weltall, Körper & Gesundheit, Sprache & Literatur) mit über 1.100 Fragen (je Kategorie 100+) – frei kombinierbar oder komplett zufällig, in allen Modi.
- **Duell (10 Fragen):** 6–7 Multiple-Choice + 3–4 Schätzfragen (Slider, „näher dran = mehr Punkte“), zufällig aus über 1.100 Fragen; schon gespielte Fragen kommen erst wieder, wenn alle anderen durch sind.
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
js/data/        questions.js + questions/<kategorie>.js (1.141 Fragen), players.js (Mock-Gegner)
js/services/    backend.js (Schnittstelle) · mockBackend.js (simulierter Server)
                online/ → transport.js (PeerJS), onlineHost.js, onlineClient.js, session.js, presence.js (Freunde)
                accounts.js (Konten), progression.js (Gehirnpunkte/Ränge/Streaks/Missionen), daily.js (Tagesquiz)
                scoring.js · bot.js · stats.js · storage.js · haptics.js
js/viewmodels/  duelPlay, reveal, multiRevealModel, home, stats/leaderboard
vendor/         peerjs.min.js, qrcode.mjs (beide MIT-Lizenz)
js/views/       home, login, profile, friends, daily, setup, play, wait, reveal, party, online, multiReveal, stats (+H2H-Detail), leaderboard, settings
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

## Online-Modus: Technik
Das Handy, das den Raum erstellt, ist der „Server“: Es zieht die Fragen, schickt sie **ohne Lösungen** an alle,
bewertet die Antworten und gibt die Ergebnisse erst frei, wenn alle fertig sind. Der kostenlose PeerJS-Vermittlungsserver
bringt die Handys nur zusammen. Eigener Vermittlungsserver optional über
`localStorage['kuizzler.peerServer'] = '{"host":"…","port":443,"path":"/","secure":true}'`.
