# Jukebox-Spiele – gemeinsame Regeln

Diese Datei gilt für **alle** Spiele der Jukebox. Jedes Spiel bindet sie über seine `CLAUDE.md` ein.
Original: `Spiele-Hub/JUKEBOX.md` – hier ändern, nicht in Kopien.

## Die Spiele

Alle liegen unter `C:\Users\nik-r\Documents\Claude\`, jedes ist ein eigenes GitHub-Repo (GitHub Pages, Branch `main`).

| Spiel | Ordner | Adresse | Lokal | Speicher-Kürzel |
|---|---|---|---|---|
| Jukebox (Übersicht, Code, Abgleich) | `Spiele-Hub` | ku3rb1s.github.io/jukebox/ | 8891 | `hub.`, `jb.` |
| Needle Drop | `Musik-Quiz` | ku3rb1s.github.io/needle-drop/ | 8890 | `mq.` |
| Older or Newer | `Older-or-Newer` | ku3rb1s.github.io/older-or-newer/ | 8892 | `oon.` |
| Gold Record | `Gold-Record` | ku3rb1s.github.io/gold-record/ | 8893 | `gr.` |
| Hit or Miss | `Hit-or-Miss` | ku3rb1s.github.io/hit-or-miss/ | 8894 | `hom.` |
| On Tour | `On-Tour` | ku3rb1s.github.io/on-tour/ | 8895 | `ot.` |
| Piano Rain | `Piano-Rain` | ku3rb1s.github.io/piano-rain/ | 8896 | `pr.` |
| Back to Back | `Encore` | jukeboxquiz.de/back-to-back/ | 8897 | `enc.` |
| Bingo | `Musik-Bingo-Lobby/mb` | ku3rb1s.github.io/musik-bingo-lobby/ | 8888 | `mb_` |

Lokal starten: im Spiel-Ordner `node server.js`. Die Liste mit Repo-Namen steht auch in `Spiele-Hub/shared/games.json`.

## Gemeinsame Dateien – nur das Original ändern

Diese Dateien sind in allen Spielen gleich. Das Original liegt in **`Spiele-Hub/shared/`**:

- `css/base.css` – Design-Basis (Farbthemen, Glas, Knöpfe, Menüs, Handy-Abstände)
- `css/fonts.css`, `fonts/` – Schrift Outfit (liegt im Spiel selbst, keine Verbindung zu Google)
- `js/i18n.js` – Sprachen: `tx('Deutscher Text')`, `translatePage()`, `setLang()`
- `js/profile.js` – gemeinsames Spielerprofil (Name + Emoji, Schlüssel `jb.profile`)
- `js/sync.js` – „Auf allen Geräten spielen“: Abgleich per persönlichem Code (siehe unten)
- `js/pwa.js`, `sw.js` – App-Modus, Zwischenspeicher, iPhone-Korrekturen (Statusleiste, kein Zoomen)
- `scripts/check-lang.js` – Übersetzungsprüfung. Spielspezifisches (Eigennamen, Tabellen mit Texten, Ausnahmen)
  steht in `scripts/lang.config.js` des Spiels – die gehört dem Spiel und wird nicht verteilt.

Bingo (früher „Musik-Bingo“) hat ein eigenes Design und eigene Sprachdateien (auch ein eigenes Prüfskript) und bekommt nur `js/pwa.js` und `sw.js`.

**Übersetzungen aller Spiele prüfen:** `node scripts/share.js --lang` (im Ordner `Spiele-Hub`, mit `-v` für Details).
Erfolge im Format `['id', 'Symbol', 'Name', 'Beschreibung']` und Farbthemen findet das Prüfskript von selbst.

**Ablauf bei einer Änderung:**
1. Datei in `Spiele-Hub/shared/` ändern.
2. `node scripts/share.js` (im Ordner `Spiele-Hub`) zeigt, welche Spiele abweichen.
3. `node scripts/share.js --write` kopiert in alle Spiele und erhöht dort `?v=` in `index.html`.
4. Jedes geänderte Spiel lokal kurz testen, dann einchecken und hochladen.

Wurde eine Kopie in einem Spiel geändert (z. B. von einer Spiel-Sitzung)? Erst zum Original machen:
`node scripts/share.js --pull <Ordner> <Datei>`, dann `--write`.

## Was alle Spiele teilen (Browser-Speicher von ku3rb1s.github.io)

- **Sprache:** `mq.lang`, `hub.lang`, `mb_lang` – `setLang()` setzt alle drei.
- **Design:** `mq.theme` (neuere Spiele), `hub.theme`, `mb_settings.theme` (Bingo). Themen: graphit, ozean, wald, abend, lila, oled.
- **Profil:** `jb.profile` = `{ name, emoji }`. Bingo schlägt den Namen beim Beitreten vor.
- **Töne & Vibration:** `jb.sfx`, `jb.vib` (fehlt = an) – nur in den Jukebox-Einstellungen umschaltbar, **nicht pro Spiel**.
  Spiele lesen `Prefs.sfx` / `Prefs.vib` (`js/profile.js`; Bingo liest `jb.vib` direkt), die native App `JBPrefs` / `JBHaptic`.
  Spielbezogene Ton-Optionen (z. B. „Spannungs-Sounds“, „Töne beim Countdown“) bleiben im Spiel. Neue allgemeine Einstellungen gehören in die Jukebox.
- **Abgleich:** `jb.sync` (Code und Stand), `jb.syncOthers` (Statistik der anderen Geräte).

Jedes Spiel speichert seine eigenen Daten nur unter seinem Kürzel (Tabelle oben). „Alles löschen“ löscht nur das
eigene Kürzel und ruft `Sync.leave()` auf.

## Abgleich zwischen Geräten (`js/sync.js` + Worker `jukebox-sync`)

- Code in der Jukebox erstellen oder eingeben: Fenster „Dein Code“ (Knopf unten auf der Startseite oder Einstellungen → „Dein Code“, Link `jukebox/#sync`, QR `jukebox/#code=…`).
- Alles wird im Browser mit dem Code verschlüsselt (AES-GCM). Der Server sieht nur eine Prüfsumme und unlesbare Daten.
  Die Prüfsumme rechnet der Server mit dem geheimen Schlüssel `PEPPER` (Cloudflare-Secret, Sicherung im Schlüsselbund des Macs)
  in den Speicher-Schlüssel um – ohne ihn sind Datenbank und öffentliche Kennungen der Bestenliste wertlos zum Raten. **`PEPPER` nie ändern oder löschen**, sonst sind alle Codes weg.
- Server: Cloudflare Worker `jukebox-sync` mit D1-Datenbank, Quelltext in `Spiele-Hub/worker/`
  (`npx wrangler deploy` im Ordner `worker`). Unbenutzte Codes nach 6 Monaten weg, nie benutzte nach 14 Tagen,
  höchstens 3 neue Codes pro Anschluss und Tag.
- **Welche Schlüssel abgeglichen werden, steht in `RULES` in `shared/js/sync.js`** (latest, max, days, day, mapmax,
  union, top, device). Statistik ist „device“: je Gerät gespeichert und zur Anzeige mit `Sync.view(key, eigenerWert)`
  zusammengezählt (Zusammenzählen in `COMBINE`).
- **Neuer Rekord-/Statistik-Schlüssel in einem Spiel?** In `RULES` (und ggf. `COMBINE`) eintragen, sonst wird er nicht abgeglichen.
- Rekorde/Statistik löschen soll auf allen Geräten gelten: nach dem lokalen Löschen `Sync.reset('präfix')` aufrufen.
- Spiele hören auf `addEventListener('jukebox-sync', …)` und zeichnen dann Startseite/Einstellungen neu.
- **Passkeys (freiwillig, Website):** „Mit Passkey sichern/anmelden“ im Fenster „Dein Code“. Der Passkey schließt den Code auf
  (WebAuthn-PRF, Code im Browser verschlüsselt; Server `/pk/` speichert nur den Block). Der Code bleibt Schlüssel und Rückfall.
  In der App nativ (iOS 18+, `Jukebox-App/…/Jukebox/JBPasskey.swift`, gleicher Server und gleiche Verschlüsselung wie `js/passkey.js` –
  Änderungen an einem auch im anderen nachziehen). Plan und Browser-Unterstützung: `docs/passkey-plan.md`.
- **Geräteliste:** `Sync.devices()` / `Sync.removeDevice(id)` – Name (Gerätetyp · Browser/App) und letzter Tag je Gerät liegen
  verschlüsselt im Code-Block (`doc.n`), abgemeldete in `doc.x`; ein abgemeldetes Gerät trennt sich beim nächsten Abgleich selbst.
- **Code wechseln:** `Sync.changeCode()` → Worker `POST /sync/<id>/move` (Stand unter neuer Prüfsumme, Bestenliste wandert mit,
  alte Passkeys gelöscht). Andere Geräte sehen „Code gilt nicht mehr“. In der App zeigt/kopiert „Dein Code“ den Code nur nach Face ID.

## Bestenliste (`js/leaderboard.js` in der Jukebox + Worker, Bereich `/lb/`)

Drei Wertungen:
- **Tages-Challenge** (Needle Drop, Gold Record, Hit or Miss): heute bzw. Summe der Woche. Aus `mq.daily`, `gr.daily.<Tag>` und `hom.daily.<Tag>`,
  nachgespielte Tage zählen nicht, pro Spiel und Tag zählt das erste Ergebnis (Tabelle `lb_score`).
- **Highscores** (Older or Newer, Gold Record, Hit or Miss): Allzeit-Rekord, nur Songauswahl „Alle“, je Stufe (und bei Older or Newer / Hit or Miss je Modus),
  damit die Werte vergleichbar sind. Aus `oon.best2.all.<stufe>.<modus>`, bei Gold Record die Zahl der Diamanten je Stufe (`gr.diamonds` + `gr.diaStart`) und `hom.best.<60s|sd>.<stufe>`. Nur höhere Werte werden übernommen (`lb_high`).
- **Serien** (Needle Drop, Gold Record, Hit or Miss): laufende Serie der Tages-Challenge. Gezeigt nur, wenn zuletzt gestern oder heute gemeldet (`lb_streak`).

Regeln:
- Eigenes Fenster, geöffnet über den goldenen Knopf oben in der Jukebox (Link: `jukebox/#bestenliste`). Anschauen kann jeder.
- Mitmachen ist freiwillig und geht in einem Schritt: Name eintragen (Pflicht), „Mitmachen“ – fehlt ein Code, wird er dabei
  erstellt; danach wird „Code sichern“ angeboten, bis er gesichert ist. Erst beim Mitmachen gehen Name, Emoji und Werte **lesbar**
  an den Server und sind öffentlich. Der Code ist das Konto, gesendet wird nur seine Prüfsumme (wie beim Abgleich).
- Die Werte trägt die Jukebox ein, wenn sie geöffnet wird (aus dem Speicher der Spiele, die Spiele selbst senden nichts).
- Server prüft: Code muss existieren, Werte müssen möglich sein (`LB_GAMES`, `LB_HIGH`, `LB_STREAK` in `worker/sync.js`), Namen ohne grobe Beleidigungen/Links.
- Austreten oder „Code löschen“ entfernt Name und alle Werte. Tagesergebnisse werden nach 60 Tagen gelöscht.
- **Neues Spiel oder neue Wertung?** In `js/leaderboard.js` (`DAILY_RESULTS`, `HIGH`, `VIEWS`) und im Worker (`LB_GAMES`, `LB_HIGH`, `LB_STREAK`)
  eintragen, neue Tabellen in `worker/schema.sql`, dann `npx wrangler d1 execute jukebox-sync --remote --file schema.sql` und `npx wrangler deploy`.

## iOS-App (`Jukebox-App`, Capacitor + native Spiele)

- Die App lädt jukeboxquiz.de (Jukebox als Startseite). Spiele mit nativer Version öffnet sie selbst (SwiftUI) –
  zurzeit **Older or Newer**, **Needle Drop**, **Bingo**, **Gold Record**, **Hit or Miss**, **On Tour** (ohne Adventskalender) und **Back to Back**. Details: `Jukebox-App/CLAUDE.md`.
- **Needle Drop:** Regeln (Leitern, Punkte, Tipps, Kategorien in `CATS`, Erfolge), Speicher-Aufbau (`mq.*`) oder Format der
  Tagesdatei geändert? Dann auch `Jukebox-App/ios/App/App/NeedleDrop/` anpassen (oder der Jukebox-Sitzung Bescheid geben).
- Native Spiele nutzen **dieselben Daten** (data/*.json online) und **dieselben Speicher-Schlüssel** wie das Web-Spiel.
- **Alle nativen Spiele sehen gleich aus und bedienen sich gleich** (Wunsch des Nutzers, gilt für jedes neue Spiel):
  Liquid Glass nur für Bedienelemente, Inhalt als ruhige Fläche, nur die gewählte Option farbig, Rückfragen in der Mitte,
  keine feste Kopfzeile, ruhig statt verspielt. Bausteine und Regeln: `Jukebox-App/CLAUDE.md` (Gestaltungsregeln).
- **Gold Record:** Regeln (Stufen, Joker, Fragearten), Speicher-Aufbau (`gr.*`), Songdateien/`DATA_V` oder Format der Tagesdatei geändert?
  Dann auch `Jukebox-App/ios/App/App/GoldRecord/` anpassen (oder der Jukebox-Sitzung Bescheid geben).
- **Hit or Miss:** Regeln für Behauptungen (`js/claims.js`), Modi/Punkte (`js/game.js`), Speicher-Aufbau (`hom.*`) oder Format von
  `tracks.json`/Tagesdatei geändert? Dann auch `Jukebox-App/ios/App/App/HitOrMiss/` anpassen (oder der Jukebox-Sitzung Bescheid geben).
- **On Tour:** Regeln (Sterne, Auswahl der Aufgaben, Freischalten), Aufgabenarten, Speicher-Aufbau (`ot.*`) oder Format von `data/tour.json`
  geändert? Dann auch `Jukebox-App/ios/App/App/OnTour/` anpassen (oder der Jukebox-Sitzung Bescheid geben). Neue Stationen in `js/stations.js` liest die App selbst
  (Zeilenformat `{ id: '…', city: '…', year: …, theme: '…', icon: '…', y: [a, b], …, game: '…'` beibehalten).
- **Older or Newer:** Regeln (DIFF, Auswahl, Zeitlimit), Speicher-Aufbau (`oon.best2.*`, `oon.stats`) oder Datenformat
  (`songs.json`) geändert? Dann auch `Jukebox-App/ios/App/App/OlderOrNewer/OONGame.swift` anpassen (oder der Jukebox-Sitzung
  Bescheid geben). Neue Texte: in `js/lang/*.js` übersetzen, dann in Jukebox-App `node scripts/build-strings.js`.

## Tages-Challenge als Datei (Needle Drop, Gold Record, Hit or Miss)

- Die Fragen/Songs jedes Tages liegen fertig berechnet in `data/daily/JJJJ-MM-TT.json` des Spiels
  (`{ v: 1, game, day, no, items: [...] }`). Website und iOS-App lesen dieselbe Datei → überall dieselbe Challenge.
- `items` ist fertig aufgelöst (Deezer-ID, Titel, Interpret, Antworten in fester Reihenfolge, richtige Antwort,
  Ersatzfragen) und sprachneutral (Art + Werte, übersetzt wird im Client mit `tx()`).
- Erzeugt von `scripts/build-daily.js` des Spiels aus der vorhandenen Spiel-Logik (heute − 30 bis + 14 Tage),
  täglich per GitHub-Workflow. Eine veröffentlichte Datei wird nie überschrieben (nur mit `--force`).
  `--check` prüft, dass Datei und Spiel-Logik dasselbe ergeben.
- Fehlt die Datei (oder offline), berechnet das Spiel die Challenge wie früher selbst.
- **Auswahl-Logik der Tages-Challenge geändert?** Dann ändern sich nur noch nicht veröffentlichte Tage – das ist gewollt.
  Den Aufbau von `items` nur abwärtskompatibel ändern, sonst `v` erhöhen (die App liest ihn mit).

## Adventskalender (1.–24. Dezember)

- Karte auf der Startseite (25.11.–6.1.) und Kalender (`#advent`) in der Jukebox: `js/advent.js`. Gespielt wird in On Tour (`on-tour/?advent=7`, `On-Tour/js/advent.js`).
- Daten: `On-Tour/scripts/build-advent.js` (läuft in `update-songs.js` mit). Sterne `ot.advent`, Serie `ot.adventDay` (mapmax), exklusive Avatare `jb.avatars` (union, `shared/js/profile.js`).
- Testen nur lokal mit `?date=2026-12-07` – dafür müssen Jukebox und On Tour unter einer Adresse laufen (`/jukebox/`, `/on-tour/`), sonst teilen sie den Speicher nicht.

## Cover (Gold Record, Older or Newer)

- Deezer liefert das Cover des Albums, auf dem der Track liegt – oft ein Sampler („Sommer Hits“, späte Soundtracks …).
  `node scripts/check-covers.js` (im Ordner Spiele-Hub) findet solche Songs und sucht das Original-Cover: erst MusicBrainz/
  Cover Art Archive (Original-Single/-Album aus der Zeit des Songs), sonst ein Album des Interpreten bei Deezer – sonst bleibt es.
- Ergebnis: `data/covers.json` im Spiel (`{ id: "mb:<release-group>" | "<deezer-md5>" }`), die Spiele übernehmen es beim Laden.
  Lädt ein Original-Cover nicht (oder nicht binnen 4 s), springt das Bild auf das Deezer-Cover zurück.
- Nach neuen Songs das Skript erneut laufen lassen (Zwischenstand in `scripts/.cache/`, Bericht `scripts/.cache/covers-report.txt`).
  `COVER_GAMES=Gold-Record` (oder `Older-or-Newer`) prüft nur ein Spiel.

## Genres (Gold Record, Hit or Miss, On Tour, Encore, iOS-App)

- Alle lesen `Gold-Record/data/genres.json` (bzw. `g` in `more.json` / `tracks.json`). Deezer liefert nur das Album-Genre, oft falsch
  („Alternative“ → Billie Eilish als Rock, Sampler → Toto als Pop). Darum gilt die geprüfte Liste `Gold-Record/scripts/genre-fix.js`
  (je Interpret, Ausnahmen je Song) – `build-genres.js` legt sie über die Deezer-Genres (auch in `more.json`), Encore liest sie direkt.
- Gegenprüfung: `node scripts/check-genres-mb.js` in Gold Record (MusicBrainz, Bericht `data/genres-report.txt`), Abweichungen
  von Hand in `genre-fix.js` entscheiden. Danach `build-genres.js`, Hit or Miss und On Tour neu bauen, `DATA_V` erhöhen.

## Neue Songs (automatisch)

- Needle Drop: GitHub-Automatik `update-billions.yml`, monatlich (Milliarden-Liste).
- ⚠️ Die GitHub-Automatiken (`update-songs.yml`) sind ABGESCHALTET: GitHub-Rechner stehen in den USA, Deezer liefert dort andere
  Track-IDs und sperrt andere Songs (Probelauf: 263 weg, 159 neu bei Older or Newer). Songdaten deshalb nur von einem Rechner in Deutschland bauen.
- Gold Record und Older or Newer: GitHub-Automatik `.github/workflows/update-songs.yml` im jeweiligen Repo, jeden Montag
  um 0:05 Uhr. Sie ruft `scripts/update-songs.js` aus der Jukebox auf: neue Songs, Originaljahre, Genres und Cover; DATA_V wird erhöht.
  Hochgeladen wird nur bei Änderungen. Per Hand: GitHub → Actions → „Songlisten aktualisieren“ → Run workflow.
- Lokal genauso: `node scripts/update-songs.js` (nur bauen + Bericht), `--commit` (hochladen), `--only gr,oon,covers,hom,ot`.
- On Tour: baut sein Paket (`scripts/build-data.js`) danach aus Hit or Miss und Gold Record – die Songs je Station werden dabei fest gewählt.
  Ein Spiel mit offenen fremden Änderungen in `data/` wird übersprungen.
- Hit or Miss: eigene Automatik zur selben Zeit (nimmt darum die Gold-Record- und Older-or-Newer-Daten der Vorwoche; so bleibt die Tägliche Challenge den ganzen Tag gleich): build-data → build-versions → build-data.

## Neues Spiel

1. Ordner neben den anderen anlegen, eigenes Repo, GitHub Pages.
2. In `Spiele-Hub/shared/games.json` eintragen (Ordner, Kürzel für `sw`), dann `node scripts/share.js --write` –
   damit bekommt es Design, Schrift, Sprachen, Profil, Abgleich und App-Modus.
3. `CLAUDE.md` im Spiel-Ordner mit der Zeile `@../Spiele-Hub/JUKEBOX.md` anlegen.
4. In `index.html` die gemeinsamen Dateien einbinden (Reihenfolge: `lang/*.js`, `profile.js`, `sync.js`, `i18n.js`, Spiel, `pwa.js`),
   Viewport mit `maximum-scale=1,viewport-fit=cover`, Manifest mit `"scope": "/"`.
5. Spieldaten nur unter einem eigenen Kürzel speichern, Rekorde/Statistik in `RULES` von `sync.js` eintragen.
6. In `Spiele-Hub/apps.json` als Kachel eintragen (siehe `Spiele-Hub/README.md`) und in die Tabelle oben.

## Arbeitsweise

- Texte im Code auf Deutsch mit `tx()`, Übersetzungen in `js/lang/{en,fr,es,nb}.js` (alle vier Sprachen pflegen).
- Bei jedem Update: `APP_VERSION` erhöhen, `CHANGELOG.md` ergänzen, `?v=` geänderter Dateien in `index.html` erhöhen.
- **Gold Record:** Die Songdaten (`data/*.json`) haben eine eigene Version `DATA_V` in `js/game.js` – nur erhöhen, wenn sich
  Songdaten geändert haben (dann bleiben sie bei normalen Updates im Zwischenspeicher der Handys).
- Ein Ergebnis ist nur in der Bestenliste, wenn es in `BOARD` in `shared/js/sync.js` steht (Tages-Challenge, Highscores, Serien) –
  neue Wertung dort und im Worker eintragen.
- Vor dem Hochladen `git pull --rebase` – oft arbeiten mehrere Sitzungen gleichzeitig an den Spielen.
  Nur die eigenen Dateien einchecken, fremde offene Änderungen nicht mit einchecken.
- Rückfragen im Spiel nicht mit `confirm()`/`alert()`, sondern mit einem Dialog im Stil des Spiels.
- Keine Anmeldung, kein Tracking, keine externen Schriften. Daten bleiben auf dem Gerät (außer beim Abgleich, verschlüsselt).
