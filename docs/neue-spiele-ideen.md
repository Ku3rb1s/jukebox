# Neue Spiele für die Jukebox – Ideen und Umsetzung (Stand 03.12.2026)

## Ausgangslage

**Was es schon gibt:**

| Spiel | Art |
|---|---|
| Needle Drop | Song am kurzen Ausschnitt erkennen |
| Older or Newer | Welcher Song ist älter? |
| Gold Record | Quiz-Leiter |
| Hit or Miss | Stimmt die Behauptung? |
| On Tour | Reise durch die Musikgeschichte |
| Piano Rain | Geschicklichkeit |
| Back to Back | Kartenspiel |
| Bingo | Gruppe, Spieleabend |

**Was wir an Daten haben** (z. B. `Hit-or-Miss/data/tracks.json`):
- ~5 900 Songs mit Jahr, Interpret, Genre (geprüft), Cover und Streams bzw. Popularität
- 2 856 Interpreten mit verwandten Interpreten (`rel`)
- Deutsch ja/nein, Herkunftsland (Bingo-Kategorie)
- Deezer liefert dazu BPM, Länge und Rang

**Was es schon kann:**
- Tagesdateien mit Baukette (`build-daily.js`, Workflow)
- Bestenliste und Abgleich
- Räume für Mehrspieler im Worker (Bingo, Back to Back)
- Native SwiftUI-Vorlage

**Was andere machen (Recherche):**
- **Heardle-Nachfolger:** Songless, Songdle, Musicle, Bandle (Instrumente kommen Schicht für Schicht dazu).
- **Ohne Audio:** Spotle (Interpret über Merkmale raten), Lyricle (Liedtext), AlbumGuessr.
- **Harmonies:** ein tägliches Musik-Rätsel im Stil von NYT Connections (16 Begriffe in 4 Gruppen) – zeigt, dass das Format für Musik funktioniert.
- **Party:** SongPop Party (Wettraten) und Music Roulette (gemeinsame Playlist, man rät, wer welchen Song beigesteuert hat – braucht Spotify Premium).

**Wichtig wegen der Musikrechte:**
- Spiele, die **ohne Audio** auskommen (nur Titel, Interpret, Jahr, Cover), hängen nicht an der Deezer- oder Apple-Erlaubnis.
- Sie wären die sichersten Kandidaten für einen App-Store-Start.

---

## Die Ideen, bewertet

| # | Idee | Art | Neu für die Jukebox? | Braucht Audio? | Aufwand (Web) | Empfehlung |
|---|---|---|---|---|---|---|
| 1 | **Mixtape** – 16 Songs in 4 Gruppen sortieren | Tägliches Rätsel | ja | nein (Hören optional) | mittel | ⭐⭐⭐ |
| 2 | **Wer war's?** – jeder wählt einen Song zur Aufgabe, die anderen raten, von wem | Party (Räume) | ja | ja (Hörproben) | mittel–groß | ⭐⭐⭐ |
| 3 | **Backstage** – Interpret des Tages über Merkmale erraten | Tägliches Rätsel | ja | nein | mittel | ⭐⭐ |
| 4 | **Zeitstrahl** – 6 Songs nach Jahr ordnen, 4 Versuche | Tägliches Rätsel | teils (wie Older or Newer) | optional | klein | ⭐⭐ (als Modus) |
| 5 | **Cover-Zoom** – Cover wird schrittweise größer/schärfer | Tägliches Rätsel | ja | nein | klein | ⭐⭐ (als Modus) |
| 6 | **Hit-Raster** – 3×3-Gitter, Zeile × Spalte (z. B. 80er × Deutsch) | Tägliches Rätsel | ja | nein | mittel | ⭐ |
| – | Herausfordern (Ergebnis-Link an Freunde) | Funktion für alle Spiele | ja | – | klein–mittel | ⭐⭐⭐ |

Nicht empfohlen:
- **Liedtexte:** Die Rechte liegen bei den Verlagen, es gibt keine freie Quelle.
- **Instrument für Instrument (wie Bandle):** Es gibt keine Einzelspuren.
- **Summen erkennen:** technisch schwer, kaum zuverlässig.
- **Noch ein Geschicklichkeitsspiel:** Piano Rain gibt es schon.

---

## 1. Mixtape (tägliches Gruppen-Rätsel) – Empfehlung Nr. 1

**Spielidee**
- 16 Kacheln, jede zeigt Titel und Interpret.
- Man findet 4 Vierergruppen, die etwas gemeinsam haben.
- Höchstens 4 Fehler. Die Gruppen haben vier Schwierigkeitsfarben.
- Antippen und halten spielt optional die Hörprobe. Das Rätsel funktioniert aber auch ohne Ton.

**Warum gut**
- Das Format ist sehr beliebt und für Musik schon erprobt (Harmonies).
- Es passt zur Tages-Challenge, Serie und Bestenliste und lässt sich prima teilen (Ergebnis-Raster wie bei Wordle).

**Gruppen aus unseren Daten** (das Skript wählt sie, mit Ablenkern):
- **Gleiches Jahr / Jahrzehnt:** 1985, 90er
- **Genre und Herkunft:** Genre (geprüfte `genre-fix.js`), Herkunftsland (Schweden, Kanada …), deutschsprachig
- **Interpret:** gleicher Interpret, verwandte Interpreten (`rel`), Featuring
- **Titel:** Wort im Titel (Farbe, Zahl, Wochentag, Vorname, „Love“, „Night“)
- **Erfolg:** über 1 Mrd. Streams (`billions.json`), One-Hit-Wonder (nur 1 Song in der Liste)
- **Lieder:** Cover-Versionen (gleicher Titel, anderer Interpret), Länge über 6 Minuten, BPM unter 80 (Deezer-Daten)

**Umsetzung**
- `scripts/build-daily.js` baut je Tag 4 Gruppen und prüft, dass keine Kachel eindeutig in zwei Gruppen passt.
- Die Mehrdeutigkeit soll gewollt sein: Ein „Ablenker“ passt scheinbar in eine andere Gruppe.
- Die Tagesdatei liegt wie gewohnt in `data/daily/JJJJ-MM-TT.json`. Web und App lesen dieselbe Datei.
- Die Oberfläche ist einfach: Gitter, Auswahl, „Prüfen“, Mischen.
- Nativ ist es ein SwiftUI-Gitter mit den vorhandenen Bausteinen.

**Kosten:**
- Web 1–2 Sitzungen, nativ 1 Sitzung.
- Bestenliste: neue Tages-Wertung (`LB_GAMES`, `DAILY_RESULTS`).

**Risiko:**
- Schlechte Gruppen sind langweilig oder unfair. Deshalb nur „sichere“ Merkmale nehmen (Jahr, geprüftes Genre, Billions-Liste).
- Die ersten 30 Tage von Hand durchsehen (Bericht wie `covers-report.txt`).

## 2. Wer war's? (Party, Räume) – Empfehlung Nr. 2

**Spielidee**
- Der Spielleiter erstellt einen Raum, alle treten per QR-Code bei (wie bei Bingo).
- Jede Runde gibt eine Aufgabe vor, z. B. „Dein Lied für eine lange Autofahrt“, „Ein Song aus deiner Schulzeit“, „Dein heimliches Lieblingslied“.
- Jede Person sucht einen Song (Deezer-Suche, Hörprobe).
- Dann laufen die Songs gemischt. Alle raten, wer welchen gewählt hat.
- Punkte gibt es für richtiges Raten und dafür, wenn einen niemand errät.

**Warum gut**
- Die Spieler wählen die Musik selbst. Es gibt keine Quizfragen und keine Datenpflege.
- Das Spiel erzählt etwas über die Leute am Tisch – dadurch wirkt es sehr sozial.
- Es ergänzt Bingo für den Spieleabend.
- Music Roulette macht das nur mit Spotify Premium. Unseres geht ohne Konto mit Hörproben.

**Umsetzung**
- Raum im Worker (`worker/`) nach dem Muster von `encore-room.js`.
- Aufbau: Phasen *wählen → hören → raten → auflösen*, dazu Lebenszeichen und Vertretung.
- Die Suche geht direkt an die Deezer-API (wie bei Bingo).
- Der Spielleiter sieht einen Bildschirm für den Fernseher (`?tv=` wie bei Bingo).
- Später kann der App Clip auch dieses Spiel zum Beitreten öffnen.

**Kosten:**
- Web 2–3 Sitzungen, nativ 2 Sitzungen.

**Risiko:**
- Die Hörproben hängen an den Musikrechten. Rechtlich ist das derselbe Fall wie Bingo mit Deezer.
- Unpassende Songs (explizite Texte): Deezer liefert dafür ein Kennzeichen, ein Filter lässt sich einschalten.

## 3. Backstage (Interpret des Tages)

**Spielidee**
- Man tippt einen Interpreten (Vorschläge aus den 2 856 der Liste).
- Danach sieht man je Merkmal, ob es passt oder ob man zu hoch oder zu niedrig liegt.
- Merkmale: Genre, Herkunftsland, Jahrzehnt des ersten Hits, Solo/Band, Anzahl Hits in der Liste, Streams.
- 8 Versuche.

**Umsetzung**
- Merkmale einmalig mit einem Skript aus MusicBrainz holen (Art = Person/Gruppe, Land, Startjahr). Den Weg gibt es schon in `check-genres-mb.js`.
- Die Tagesdatei enthält nur die ID.

**Kosten:**
- Daten 1 Sitzung, Spiel 1 Sitzung (Web), nativ 1 Sitzung.

## 4. und 5. Kleine Ergänzungen statt neuer Spiele

- **Zeitstrahl:** als neuer Modus in *Older or Newer* („Ordnen“). 6 Karten ziehen, 4 Versuche, richtige Plätze werden grün. Die Daten gibt es schon. Aufwand klein.
- **Cover-Zoom:** als Kategorie oder Modus in *Needle Drop* oder *Gold Record*.
  - Das Cover startet bei 1000 % Zoom, verschwommen.
  - Mit jedem Fehlversuch wird es schärfer, dazu Auswahlantworten.
  - Auch ohne Ton spielbar. Aufwand klein.

## Funktion für alle: Herausfordern

**Spielidee**
- Nach einem Spiel „Herausfordern“ tippen: Ein Link geht an Freunde (gleicher Zufallswert bzw. gleiche Fragen).
- Der Freund spielt dieselben Songs und sieht danach den Vergleich.

**Umsetzung**
- Der Link enthält Spiel, Seed und Punkte; der Server braucht nichts.
- Der Vergleich passiert im Browser.
- Mit Konto-Code kann das Ergebnis optional zurück an den Herausforderer gehen (Worker, kurzer Eintrag).

**Warum gut**
- Mehr neue Spieler über geteilte Links, ohne Werbung.

---

## Empfohlene Reihenfolge

1. **Mixtape** (Web, dann nativ): neues tägliches Spiel ohne Audio-Abhängigkeit, mit wenig Pflege.
2. **Zeitstrahl-Modus** in Older or Newer: schneller Gewinn, nutzt vorhandene Daten.
3. **Wer war's?**: das Party-Spiel neben Bingo. Wichtig, aber erst wenn die Musikfrage (Deezer-Antwort) klarer ist.
4. **Herausfordern** als gemeinsame Funktion.
5. Danach Backstage oder Cover-Zoom, je nachdem, was die Tester mögen.

## Neues Spiel anlegen

Ablauf aus `JUKEBOX.md`:
- Ordner und Repo anlegen.
- In `shared/games.json` eintragen und `share.js --write` laufen lassen.
- `CLAUDE.md` mit `@../Spiele-Hub/JUKEBOX.md` anlegen.
- Kachel in `apps.json` eintragen.
- Speicher-Kürzel festlegen (z. B. `mix.` für Mixtape, `wer.` für Wer war's?) und Rekorde in `RULES` von `sync.js` eintragen.
- Bestenliste: `leaderboard.js` und Worker ergänzen.
- Nativ: eigener Ordner in `Jukebox-App/ios/App/App/` nach den Gestaltungsregeln.

## Quellen

- [Heardle-Alternativen (Überblick)](https://www.positioniseverything.net/games-like-heardle-22-daily-music-guessing-alternatives-that-still-work/)
- [Bandle im App Store](https://apps.apple.com/app/id6471419531)
- [Harmonies – Musik-Rätsel im Connections-Stil](https://ofzenandcomputing.com/harmonies-answers-today/)
- [Music Roulette](https://apps.apple.com/app/id1086459730)
- [SongPop Party](https://apps.apple.com/us/app/songpop-party/id1551639567)

---

## Teil 2: Aufwendigere Spiele nur für die App (nativ, iOS) – Stand 03.12.2026

**Warum nur App?**
- Apples Werkzeuge können Dinge, die im Browser kaum gehen:
  - RealityKit/SceneKit (3D)
  - AVAudioEngine (Ton in Echtzeit verändern)
  - Accelerate/vDSP (Ton analysieren)
  - Core Motion (Neigen)
  - Core Haptics
  - GameKit (Mitspieler über Game Center)
- Diese Spiele bekommen **keine Web-Version** – das halbiert den Aufwand.

**Gestaltung:** Auch 3D bleibt ruhig und edel, nach den Gestaltungsregeln in `Jukebox-App/CLAUDE.md`:
- Glas nur für Bedienung, dunkler Grund, wenige weiche Lichter, kein Effektgewitter.
- Bewegung mit Sinn: Physik, Tiefe, Licht auf Vinyl.

| # | Idee | Kurz | Technik | Aufwand | Empfehlung |
|---|---|---|---|---|---|
| 1 | **Mischpult** | Song erkennen, obwohl er verfremdet läuft: rückwärts, halbes Tempo, nur Bass, wie durchs Telefon, unter Wasser | AVAudioEngine (TimePitch, EQ, Reverb, Rückwärts-Puffer) | **klein–mittel** | ⭐⭐⭐ |
| 2 | **Scherben** | Cover ist in 3D-Scherben zerlegt, die im Raum schweben; durch Neigen des iPhones fügen sie sich zusammen, dazu läuft der Song | RealityKit + Core Motion | mittel | ⭐⭐⭐ |
| 3 | **Die Jukebox-Show** | Fernsehshow für den Spieleabend: 3D-Bühne auf iPad/Fernseher (AirPlay), Handys als Buzzer, Runden aus allen Spielen | RealityKit, zweiter Bildschirm, Raum-Server wie Bingo | groß | ⭐⭐⭐ (Party) |
| 4 | **Plattenkiste** | In einer 3D-Plattenkiste blättern (Physik, Wischen); Aufgaben wie „Zieh die 3 Platten aus 1984“ – beim Antippen läuft der Song | RealityKit + Haptik | mittel–groß | ⭐⭐ |
| 5 | **Klangbild** | Song zuerst nur als 3D-Landschaft aus seinen Frequenzen sehen (stumm), Ton kommt Stück für Stück dazu | AVAudioFile + vDSP (FFT) + Metal/RealityKit | mittel–groß | ⭐⭐ (besonders) |
| 6 | **Kopf an Kopf** | 1-gegen-1 über Game Center mit den vorhandenen Fragen, in Echtzeit oder als Runde zum Nachspielen | GameKit (Matchmaking, ohne eigenen Server) | mittel | ⭐⭐ |

### 1. Mischpult (Empfehlung zum Anfangen)

**Spielidee**
- 10 Songs, jeder kommt verfremdet. Je früher erkannt, desto mehr Punkte.
- Die Verfremdung wird Schritt für Schritt schwächer, z. B. rückwärts → halbes Tempo → normal, aber nur Bass → normal.
- Bedient wird über ein schönes Mischpult: Regler im Liquid-Glass-Stil, die sich beim Auflösen bewegen, mit Haptik bei jedem Schritt.

**Technik**
- Die Hörprobe wird einmal geladen und in AVAudioEngine bearbeitet: AVAudioUnitTimePitch, AVAudioUnitEQ, AVAudioUnitReverb, AVAudioUnitDistortion.
- Rückwärts: Puffer umdrehen.
- Daten: die Songlisten von Needle Drop bzw. Gold Record. Antworten über die Suche aus Needle Drop.

**Warum zuerst?**
- Wenig neue Technik, schnell spielbar.
- Fühlt sich sofort neu an, und ein Effekt-Ratespiel gibt es bei uns noch nicht.
- Tages-Challenge ist möglich (mit fester Effekt-Reihenfolge).

**Aufwand:** 2 Sitzungen.

### 2. Scherben

**Spielidee**
- Das Cover zerfällt in 20–40 Scherben, die in Tiefe gestaffelt schweben.
- Nur aus einem bestimmten Blickwinkel ergeben sie das Bild. Man neigt das iPhone, bis es passt (Parallaxe).
- Je schneller erkannt, desto mehr Punkte; der Song läuft leise dazu.
- Schwer-Modus: Graustufen oder mehr Scherben.

**Technik**
- RealityKit-Szene; jede Scherbe ist ein Ausschnitt der Cover-Textur.
- Core-Motion-Lage steuert die Kamera. Haptik, wenn das Bild „einrastet“.
- Cover gibt es schon (`covers.json`).

**Aufwand:** 2–3 Sitzungen. Läuft auch ohne Ton.

### 3. Die Jukebox-Show

**Spielidee**
- Ein Abend wie eine Quizshow: Bühne mit Licht, Moderationstexte (Sprachausgabe möglich) und 3–4 Runden.
- Runden: „Erkennen“, „Älter oder neuer“, „Hit or Miss“ und als Finale die „Goldene Platte“.
- Das iPad oder der Fernseher (AirPlay) zeigt die Bühne; Mitspieler buzzern am eigenen Handy.

**Technik**
- RealityKit-Bühne (einfache Formen, Licht, Kamerafahrten).
- Zweiter Bildschirm über `UIWindowScene` für externe Displays.
- Buzzer über den vorhandenen Raum-Server (wie Bingo) – Mitspieler auch per Web/App Clip.

**Aufwand:** 4–6 Sitzungen. Großer Spaß-Wert für Spieleabende, passt zu Bingo.

### 4.–6. kurz
- **Plattenkiste:** Sehr haptisch (Platten kippen mit Physik). Die Aufgaben nutzen Jahr und Genre aus den Daten.
- **Klangbild:** Technisch spannend und neu, aber schwer gut lesbar zu machen. Vorher als Prototyp testen.
- **Kopf an Kopf:** Kein eigener Server nötig. Braucht Game-Center-Anmeldung und ist mit dem App-Store-Start verbunden (Game Center funktioniert mit TestFlight nur eingeschränkt).

### Hinweise für alle nativen Spiele
- **Musikrechte:** Wie überall Deezer-Hörproben – dieselbe offene Frage. Scherben geht auch ohne Ton.
- **Speicher-Kürzel und Abgleich wie bisher:**
  - Kürzel z. B. `mx.` (Mischpult), `sh.` (Scherben).
  - Rekorde in `RULES` von `sync.js` eintragen; die Website gleicht sie mit ab, auch ohne Web-Spiel.
- **Bestenliste:** Neue Wertungen im Worker und in `leaderboard.js` eintragen; die Website zeigt sie dann auch.
- **iPad und Querformat mitdenken.** RealityKit läuft ab iOS 17 (Mindestversion der App).
