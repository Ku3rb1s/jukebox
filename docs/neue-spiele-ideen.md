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

---

## Teil 3: Party und „Stadt, Land, Fluss“ – Stand 04.12.2026

**Was der Markt zeigt (Recherche):**
- **Stadt-Land-Fluss-Apps** (StopotS, Stadt Land Fluss Multiplayer …) sind beliebt. Keine hat eine echte Musik-Ausgabe, die Antworten gegen eine Songliste prüft. Musik taucht dort höchstens als frei getippte Kategorie auf.
- **Musik-Partyspiele** (Hitster-Begleit-Apps, TeamTunes, SongPop Party, Dex Music Clash) sind fast alle „Song hören und raten“. Das haben wir mit Bingo schon.
- **Bluffen mit Musik:** Bisher gibt es nur Verse Surf (falsche Liedzeilen). Ein Spiel, bei dem man **falsche Songtitel** erfindet und die anderen den echten finden müssen, scheint es nicht zu geben.
- **Ein Handy für alle** (Music Charades, „Stirn-Raten“) funktioniert immer, braucht aber keinen Server und keine Hörproben.

**Was unsere Daten hergeben:**
- 5 898 Songs und 2 856 Interpreten (`Hit-or-Miss/data/tracks.json`) mit Jahr, Genre, Streams und Popularität.
- Je Anfangsbuchstabe gibt es genug Titel und Interpreten (z. B. S: 603/239, B: 427/236, L: 417/161, H: 303/58).
- Zu dünn sind nur **Q, X, Z** (unter 25 Titel), U und V sind knapp. Diese Buchstaben gar nicht oder nur selten ziehen.
- Die Liste der verwandten Interpreten (`rel`) ist mit 43 Einträgen zu klein für Ketten-Rätsel über „verwandte Interpreten“.

### Bewertung

| # | Idee | Art | Braucht Audio? | Server | Aufwand | Spaß | Empfehlung |
|---|---|---|---|---|---|---|---|
| 1 | **Partykiste** – Stirn-Raten, Song-Tabu, Summen, Zeile singen | ein Handy, Gruppe | nein | nein | klein | sehr hoch | ⭐⭐⭐ zuerst |
| 2 | **Stadt, Land, Song** – Buchstabe, Musik-Kategorien, „Stopp!“ | Raum + Tagesmodus | nein (optional) | Raum | mittel | sehr hoch | ⭐⭐⭐ |
| 3 | **Echt jetzt?** – falsche Songtitel erfinden, den echten finden | Raum | nein | Raum | mittel | sehr hoch | ⭐⭐⭐ |
| 4 | **Schätzt mal!** – Streams, Jahr, Tempo schätzen und auf die beste Schätzung setzen | Raum | nein | Raum | mittel | hoch | ⭐⭐ |
| 5 | **Musik-Kette** – Interpret mit dem letzten Buchstaben des vorigen | ein Handy oder Raum | nein | – | klein | mittel | ⭐ als Modus von 2 |

**Gemeinsamer Unterbau für 2–4:** einen **allgemeinen Party-Raum** im Worker nach dem Vorbild von `worker/bingo-room.js` bauen:
- Raum-Code und QR-Code.
- Fernseher-Ansicht und Handys als Eingabe.
- Spielleiter, Runden und Abstimmungen.

Dann brauchen Stadt, Land, Song, Echt jetzt?, Schätzt mal! und das ältere „Wer war's?“ (Teil 1) nur noch ihre Spielregeln. Für die App gibt es den App Clip schon (QR scannen und mitspielen ohne Installation).

### 1. Partykiste (Empfehlung zum Anfangen)

Ein Handy wird herumgereicht oder liegt auf dem Tisch. Zwei Teams spielen 60-Sekunden-Runden und zählen die Punkte.

**Modi:**
- **Stirn:** Das Handy an die Stirn halten, darauf steht ein Interpret oder Song. Die anderen erklären. Handy nach unten kippen heißt richtig, nach oben heißt weiter.
  - Nativ: CoreMotion.
  - Web: `DeviceOrientationEvent`, das auf dem iPhone eine Erlaubnis braucht.
- **Song-Tabu:** Den Song erklären, ohne verbotene Wörter zu sagen. Die verbotenen Wörter entstehen **automatisch aus den Daten**: Wörter aus dem Titel, der Name des Interpreten, das Jahrzehnt. Man muss also nichts von Hand pflegen.
- **Summen:** Den Song nur summen oder pfeifen, das Team rät.
- **Zeile singen:** Ein Wort erscheint („Liebe“, „Nacht“, „Sonne“, „Herz“ …). In 10 Sekunden muss eine Liedzeile mit diesem Wort gesungen werden, die Gruppe entscheidet.
  - Die Wortliste pflegen wir selbst.
  - Die Liedtexte bringen die Spieler mit, also keine Rechtefrage.

**Warum zuerst:**
- Kein Server, keine Hörproben, läuft offline. Damit ist es auch die sicherste Wahl für den App-Store-Start.
- Schnell gebaut.
- Leicht, mittel und schwer ergeben sich aus der Popularität.
- Filter nach Jahrzehnt und Genre wie in den anderen Spielen.

Kürzel z. B. `pk.`.

### 2. Stadt, Land, Song

Wie Stadt, Land, Fluss, aber mit Musik. Ein Buchstabe wird gezogen (gewichtet, ohne Q, X und Z). Jeder füllt die Kategorien auf seinem Handy aus. Wer fertig ist, ruft **„Stopp!“**, die anderen haben dann noch 5 Sekunden.

**Kategorien**
- **Vom Spiel prüfbar:** Song, Interpret, Song aus den 80ern (bzw. einem gezogenen Jahrzehnt), Rock- oder Pop-Song (Genre), Song mit mehr als einer Milliarde Streams.
- **Von der Gruppe bewertet:** Instrument, Album, Musikfilm, „Song mit einem Tier/einer Farbe/einer Zahl im Titel“, „Song zum Autofahren“.
- Die Gruppe wählt die Kategorien vorher aus, wie bei Bingo.

**Prüfen**
- Eingaben werden angeglichen: Umlaute, Groß- und Kleinschreibung, Artikel und Satzzeichen zählen nicht, ein bis zwei Tippfehler sind erlaubt.
- Was in unserer Liste steht, gilt sofort und zeigt beim Auflösen sein Cover. Mit Hörprobe, sofern die Musikfrage geklärt ist, ist das der „Aha“-Moment auf dem Fernseher.
- Was unbekannt ist, wird von der Gruppe per Daumen hoch oder runter abgestimmt, wie beim echten Spiel.

**Punkte (klassisch)**
- 20 Punkte, wenn man als Einziger in der Kategorie eine Antwort hat.
- 10 Punkte für eine Antwort, die sonst niemand hat.
- 5 Punkte, wenn jemand anderes dieselbe Antwort hat.

**Tagesmodus „Buchstabe des Tages“** (allein, Tagesdatei wie bei den anderen):
- In 90 Sekunden so viele Songs und Interpreten mit dem Buchstaben eintippen wie möglich. Es zählt nur, was in der Liste steht.
- Seltene Treffer (wenige Streams) bringen mehr Punkte.
- Danach zeigt das Spiel die bekanntesten Songs, die man vergessen hat („Wie konnte ich *Bohemian Rhapsody* vergessen?!“). Das ist gut zum Teilen und passt in die Bestenliste.

### 3. Echt jetzt? (Bluff-Spiel)

Der Fernseher zeigt einen Interpreten mit Jahr und Cover-Ausschnitt, z. B. „Modern Talking, 1985“.

**Ablauf einer Runde**
1. Jeder erfindet in 45 Sekunden einen **Songtitel, der echt klingen könnte**.
2. Das Spiel mischt alle erfundenen Titel mit dem echten und manchmal mit einem echten Titel eines *anderen* Interpreten als Falle.
3. Jeder stimmt ab, welcher Titel echt ist.

**Punkte**
- Für jeden, den man mit seinem Titel hereingelegt hat.
- Fürs Finden des echten Titels.
- Tippt jemand versehentlich einen echten Titel des Interpreten ein, sagt das Spiel „Zu echt!“ und er muss einen neuen erfinden (Prüfung gegen die Liste).

**Abwandlungen**
- Jahr bluffen.
- „Welcher Interpret hat diesen Song gesungen?“ mit erfundenen Interpretennamen.

**Warum gut:** Bluffen ist der lustigste Teil vieler Partyspiele, für Musiktitel gibt es das so noch nicht, es braucht keinen Ton und die Daten liefern unendlich viele Runden.

### 4. Schätzt mal!

Die Fragen kommen aus den Daten, zum Beispiel:
- Wie viele Streams hat „Africa“?
- Aus welchem Jahr ist der Song?
- Wie viele Songs von ABBA sind in unserer Liste?
- Tempo (BPM) und Länge, die Deezer liefert.

**Ablauf**
- Alle schätzen auf dem Handy.
- Der Fernseher sortiert die Schätzungen.
- Dann setzt jeder Chips auf die Schätzung, die am nächsten liegt, ohne darüber zu sein.

Lustig, weil auch Leute ohne Musikwissen mitwetten können. Gut als zweites Raum-Spiel, wenn der Party-Raum steht.

### 5. Musik-Kette (kurz)

Der nächste Interpret muss mit dem letzten Buchstaben des vorigen anfangen (Nena → ABBA → Adele → …). Dazu kommen 10 Sekunden Zeitlimit und keine Wiederholungen, geprüft gegen die Liste. Das ist zu klein für ein eigenes Spiel. Es passt gut als Modus in die Partykiste (Handy weiterreichen) oder als Pausenspiel in Stadt, Land, Song.

### Empfohlene Reihenfolge (gesamt, mit Teil 1 und 2)

1. **Partykiste:**
   - Web und nativ.
   - Schnell gebaut, offline, ohne Rechtefrage, sofort Spaß in der Gruppe.
2. **Party-Raum** im Worker, gleich mit **Stadt, Land, Song**: das große neue Gruppenspiel, dazu der Tagesmodus „Buchstabe des Tages“.
3. **Echt jetzt?** im selben Raum.
4. **Mixtape** (Teil 1) als neues tägliches Rätsel und **Mischpult** (Teil 2) als native Besonderheit.
5. Danach **Schätzt mal!** und **Wer war's?**, beide im Party-Raum.

### Quellen (Teil 3)
- [StopotS – Stadt, Land, Fluss (App Store)](https://apps.apple.com/DE/app/id1451540497)
- [Stadt Land Fluss Multiplayer (App Store)](https://apps.apple.com/de/app/stadt-land-fluss-multiplayer/id890869197?ls=1)
- [Stuttgarter Zeitung: Kategorien für Stadt, Land, Fluss](https://www.stuttgarter-zeitung.de/wissen/stadt-land-fluss-kategorien-mhsd-79032148.html)
- [Hitster-Alternativen (AlternativeTo)](https://alternativeto.net/software/hitster)
- [TeamTunes (App Store)](https://apps.apple.com/us/app/teamtunes-game/id6759209061)
- [Verse Surf (Steam)](https://store.steampowered.com/app/1315390/Verse_Surf)
- [Music Charades (App Store)](https://apps.apple.com/tc/app/music-charades/id878048231)
- [Jackbox: Dodo Re Mi](https://www.jackboxgames.com/games/dodo-re-mi)
