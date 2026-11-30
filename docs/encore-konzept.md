# Encore – Konzept

> Das Spiel heißt jetzt **Back to Back** (jukeboxquiz.de/back-to-back/, Repo Ku3rb1s/back-to-back). Ordner, Code und Server-Pfade heißen weiter „Encore“/„enc“. Der Ruf bei der letzten Karte bleibt „Zugabe!“.

Stand: 29.11.2026 · Prototyp (Schritt 1) gebaut: `../Encore` – Abweichungen vom Entwurf unten unter „Stand Prototyp“

## In einem Satz

Ein Ablege-Kartenspiel, bei dem jede Karte ein Song ist: Lege einen Song ab, der zum obersten passt (gleiches Jahrzehnt,
gleiches Genre oder gleicher Interpret) – aber Jahr und Genre deiner Karten siehst du nicht. Du musst sie **wissen**.
Wer zuerst keine Karten mehr hat, bekommt die Zugabe: „Encore!“

Eigenes Spiel: eigener Name, eigene Karten, eigene Regeln – die Grundidee „passende Karte ablegen“ ist frei,
wir bauen kein bestehendes Kartenspiel nach.

## Warum es zur Jukebox passt

- Musikwissen ist der Kern (nicht Glück): Wer Songs zeitlich einordnen kann, gewinnt.
- Es ist das erste Spiel **gegeneinander** – bisher spielt man allein oder (Bingo) miteinander.
- Fast alles ist schon da: Songdaten mit geprüften Jahren und Genres, Cover, Ausschnitte, Lobby (Firebase), Profil, Bestenliste.

## Regeln

### Karten
- **Song-Karten (ca. 80 je Spiel):** aus bekannten Hits (Bekanntheit wie bei Gold Record: Milliarden-Streams, geprüfte Hits),
  gemischt über die Jahrzehnte, je Interpret höchstens 3 Karten. Jede Karte hat: Cover, Titel, Interpret, **Jahr**, **Genre**.
- **Aktionskarten (ca. 20):**
  - **Rewind** – Spielrichtung dreht sich um
  - **Pause** – der Nächste setzt aus
  - **Encore +2** – der Nächste zieht 2 Karten (kann mit eigener +2 weitergegeben werden)
  - **Remix** – du bestimmst das Jahrzehnt, das als Nächstes gilt (passt immer)
  - **Feature** – du darfst direkt einen zweiten Song desselben Interpreten mit ablegen
  - **Mixtape** – passt auf alles, der Nächste muss irgendeinen Song ablegen (selten, 2 Stück)

### Ablauf
1. Jeder bekommt 7 Karten, eine Song-Karte liegt offen in der Mitte (auf dem Plattenteller).
2. Wer dran ist, legt eine Karte ab, die passt: **gleiches Jahrzehnt** oder **gleiches Genre** oder **gleicher Interpret**
   wie der oberste Song – oder eine passende Aktionskarte. Sonst: 1 Karte ziehen (darf sie sofort spielen, wenn sie passt).
3. **Das Wissens-Element:** Auf deinen eigenen Karten siehst du Cover, Titel und Interpret – **Jahr und Genre sind verdeckt.**
   Du legst ab und sagst, warum es passt („80er“, „Pop“ oder „gleicher Interpret“).
   Die Karte dreht sich um (Jahr und Genre erscheinen):
   - stimmt → bleibt liegen, der Song spielt kurz
   - stimmt nicht → Karte zurück auf die Hand, **2 Strafkarten**. Kurzer „Kratzer“-Ton.
4. **„Zugabe!“:** Wer nur noch eine Karte hat, tippt auf „Zugabe!“. Vergessen und ein anderer tippt zuerst „Erwischt!“ → 2 Karten.
5. Wer zuerst keine Karten mehr hat, gewinnt die Runde und bekommt die Punkte der Restkarten der anderen
   (Song 5, Aktionskarte 10). Ein Spiel geht bis 100 Punkte oder über 3 Runden.

### Stufen
- **Leicht:** Jahr und Genre sind sichtbar – reines Kartenspiel (für Kinder, Einstieg, Spieleabend mit Gästen).
- **Normal:** Jahr und Genre verdeckt, passend genügt „Jahrzehnt / Genre / Interpret“ (wie oben).
- **Profi:** zusätzlich „gleiches Jahr ±2“ als eigene Regel mit Bonuspunkten; Strafen höher.

### Stand Prototyp (durch Simulation festgelegt)
- 60 Song-Karten + 20 Aktionskarten, je Interpret höchstens 2 – kürzere Runden.
- Nach einer Aktionskarte gilt weiter der Song darunter (sonst passt zu oft nichts).
- Kein Neumischen: Ist der Stapel leer, endet die Runde, wer die wenigsten Karten hat, gewinnt.
- Gegner merken sich aufgedeckte Karten und riskieren Schätzungen nur, wenn nichts Sicheres passt (Fehlerquote auf „Normal“ ≈ 13 %).
- Prüfen: `node scripts/simulate.js` im Ordner Encore (0 hängende Spiele).

## Spielarten

| Art | Wie | Gerät |
|---|---|---|
| **Solo** | gegen 1–3 Computer-Gegner | ein Gerät |
| **Lobby** | 2–6 Spieler, Beitritt per QR-Code wie bei Bingo; Lücken mit Computer-Gegnern füllbar | jeder sein Handy |
| **Tages-Partie** (später) | alle bekommen dieselbe Starthand gegen dieselben Computer-Gegner – Bestenliste | ein Gerät |

**Computer-Gegner** spielen wie Menschen mit Wissenslücken: Je nach Stufe „kennen“ sie das Jahr eines Songs mit einer
Wahrscheinlichkeit, die von seiner Bekanntheit abhängt (große Hits fast sicher, Unbekanntes geraten). So machen auch sie
Fehler und ziehen Strafkarten – sie fühlen sich menschlich an, nicht allwissend. Namen und Avatare wie Spieler
(„DJ Vinyl 🎧“, „Kassettenkind 📼“).

## Gestaltung – 2D, 3D oder dazwischen?

**Empfehlung: „2,5D“ – flache Karten auf einem Tisch, aber mit echter Tiefe in den Bewegungen. Kein 3D-Spiel.**

| | 2,5D (Empfehlung) | Echtes 3D (RealityKit / three.js) |
|---|---|---|
| Aussehen | Karten mit Schatten, Neigung, Umdrehen in 3D, Fächer | Tisch und Karten als 3D-Modelle, Kamera |
| Web + App gleich | ja (CSS 3D + SwiftUI `rotation3DEffect`) | zwei völlig verschiedene 3D-Welten |
| Leistung / Akku | sehr gut, auch auf alten Handys | schwer, warm, lädt länger |
| Liquid Glass, Barrierefreiheit | passt, VoiceOver lesbar | kaum |
| Aufwand | mittel | groß (3D-Modelle, Licht, Kamera) |

Das Gefühl von 3D kommt über Bewegung, nicht über 3D-Modelle: Karten drehen sich beim Aufdecken um die eigene Achse,
fliegen mit Schwung auf den Teller, die Hand ist ein Fächer, der sich beim Antippen leicht anhebt.

### Der Tisch
- **Mitte: ein Plattenteller** statt Ablagestapel. Die abgelegte Karte gleitet darauf, wird zur Platte, dreht sich –
  und der Song spielt (10 s). Unter dem Teller ein kleiner Stapel der letzten Karten (leicht versetzt).
- **Nachziehstapel** daneben: Rückseiten mit Jukebox-Muster.
- **Gegner** oben als Avatare im Halbkreis (Emoji + Name + Zahl der Karten, Fächer aus Rückseiten). Wer dran ist,
  leuchtet; ein feiner Ring zeigt die Bedenkzeit.
- **Eigene Hand** unten als Fächer. Antippen hebt die Karte; nach oben wischen oder zweites Antippen = ablegen.
  Bei „Normal“ fragt eine kleine Auswahl „Warum passt es? 80er · Pop · Interpret“ (Liquid-Glass-Knöpfe).
- **Hintergrund:** ruhige dunkle Bühne wie bei Gold Record, Akzentfarbe des Spiels (Vorschlag: Neon-Türkis/Magenta).

### Die Karten
- Hochformat, große Ecken. **Oben das Cover**, darunter Titel und Interpret.
- **Unten ein Farbband für das Jahrzehnt** (50er … 2020er je eine Farbe) mit der Jahreszahl und einem Genre-Symbol –
  auf eigenen Karten verdeckt („?“ und neutrale Farbe), bis sie aufgedeckt werden.
- Aktionskarten ohne Cover: großes Symbol (⏪ Rewind, ⏸ Pause, +2, 🎛 Remix, 🎤 Feature, 📼 Mixtape) auf Verlauf.
- Ruhig, nicht verspielt (Gestaltungsregeln der App): Farbe nur auf dem Band und auf der gewählten Karte.

### Töne & Vibration
- Ablegen: „Nadel setzt auf“; richtig: kurzer Akkord + `correct()`; falsch: Platten-Kratzer + `wrong()`;
  „Zugabe!“: Applaus kurz + `celebrate()`; Strafkarten: zwei dumpfe Stöße.

## Technik

### Gemeinsame Spiel-Logik
- Regeln, Kartenstapel und Computer-Gegner einmal als klar beschriebene Logik – im Web (JavaScript) und nativ (Swift)
  gleich umgesetzt, mit gemeinsamen Tests (gleicher Zufalls-Startwert → gleicher Spielverlauf), wie bei On Tour/Advent.

### Lobby (Cloudflare Durable Objects – Entscheidung 29.11.2026, siehe `backlog.md`)
- Nicht Firebase wie Bingo, sondern ein Raum pro Spiel als Durable Object im Worker `jukebox-sync` (WebSocket, Hibernation-API),
  kostenlos und ohne Grenze von 100 Plätzen.
- **Der Raum rechnet** (statt des Gastgeber-Handys): Er hält Stapel und Hände, prüft Züge und führt die Computer-Gegner.
  So bleiben verdeckte Karten wirklich verdeckt – jedes Handy bekommt nur die eigene Hand.
- Spieler schicken nur ihren Zug; der Raum schickt allen den neuen Stand (ohne fremde Hände).
- Datenmenge pro Zug winzig (< 1 KB) – ein Spiel mit 6 Spielern ≈ 200–400 KB.
- Wer die Verbindung verliert, wird nach 30 s von einem Computer-Gegner vertreten und kann jederzeit wieder einsteigen.

### Speicher & Abgleich
- Kürzel `enc.` (Statistik `enc.stats` → `RULES`/`COMBINE` in `sync.js`, Erfolge `enc.ach`).
- Bestenliste später: Siege gegen Computer auf „Profi“ oder Tages-Partie.

## Bildschirme

1. **Start:** Hero-Karte („Encore – leg den passenden Song“), Knöpfe „Allein spielen“ · „Mit Freunden“ (Lobby) ·
   Stufe · Regeln.
2. **Lobby:** QR-Code, Spielerliste, „Computer-Gegner hinzufügen“, Start.
3. **Tisch:** wie oben beschrieben.
4. **Rundenende:** Sieger groß, Restkarten der anderen fliegen zum Punktestand, „Nächste Runde“.
5. **Spielende:** Platzierung, Statistik (richtig eingeordnet in %, längste Serie ohne Fehler), Teilen, Nochmal.
6. **Einstellungen:** wie alle Spiele (Regeln, Statistik, Erfolge, Daten & Musik, Neuerungen).

## Bauplan

| Schritt | Inhalt | Ergebnis |
|---|---|---|
| 1 | Regeln + Kartenstapel + Computer-Gegner im Web, Solo | spielbarer Prototyp zum Ausprobieren |
| 2 | Tisch-Gestaltung, Animationen, Töne | fühlt sich nach Spiel an |
| 3 | Lobby (Raum als Durable Object, Gastgeber, Wiedereinstieg) – gebaut 29.11.2026 (Encore 0.9.0, `worker/encore-room.js`), Worker noch nicht hochgeladen | Spieleabend mit Freunden |
| 4 | Native App (SwiftUI) mit derselben Logik | in der Jukebox-App |
| 5 | Erfolge, Statistik, Tages-Partie, Bestenliste | Langzeit-Motivation |

Schritt 1 zuerst, weil man erst beim Spielen merkt, ob die Regeln Spaß machen (Kartenzahl, Strafen, Aktionskarten).

## Offene Entscheidungen

1. Name „Encore“ und Ruf „Zugabe!“ – passt das?
2. Jahr/Genre auf der eigenen Hand verdeckt (Wissensspiel) als Standard – oder sichtbar (Kartenspiel) als Standard?
3. Zeitlimit pro Zug in der Lobby (Vorschlag: 30 s, danach zieht man automatisch)?
4. Höchstzahl Spieler: 6 (Vorschlag) oder 8?
5. Soll der Song bei jedem Ablegen spielen oder nur auf Wunsch (Spieleabend: an, unterwegs: aus)?
