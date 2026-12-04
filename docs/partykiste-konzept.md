# Partykiste – Konzept (Stand 04.12.2026)

> **Ein Handy, eine Gruppe, sofort los.** Musik-Partyspiele zum Erklären, Raten, Summen und Singen.
> Kein Server, keine Hörproben, keine Anmeldung, läuft offline.

Einordnung und Vergleich mit den anderen Ideen: `docs/neue-spiele-ideen.md` (Teil 3).

---

## 1. Grundsätze

- **In 30 Sekunden spielbereit.**
  - Öffnen → Modus antippen → „Los“.
  - Teams und Stapel haben gute Voreinstellungen und merken sich die letzte Wahl.
- **Ein Gerät für alle.** Das Handy wird herumgereicht oder liegt auf dem Tisch. Mitspieler brauchen nichts.
- **Kein Ton aus dem Spiel nötig.** Die Musik machen die Spieler selbst (erklären, summen, singen). Dadurch:
  - keine Rechtefrage mit Deezer oder Apple,
  - funktioniert im Zug, im Ferienhaus, ohne Netz,
  - die sicherste Jukebox-App für einen App-Store-Start.
- **Karten kommen aus unseren Daten.** Kaum Handarbeit, nur eine kleine Liste für Korrekturen.
- **Gestaltung wie alle Jukebox-Spiele:**
  - Menüs und Einstellungen ruhig.
  - Während einer Runde darf es lauter sein: große Schrift, Farbe der Runde, kurzer grüner bzw. roter Blitz, Ton und Vibration (über `Prefs.sfx` / `Prefs.vib`).

---

## 2. Ablauf eines Abends

```
Start ─► Spieler/Teams ─► Modus ─► Stapel ─► [ Übergabe ─► 3-2-1 ─► Runde ─► Rundenergebnis ] × n ─► Sieger
```

1. **Spieler/Teams**
   - Standard sind 2 Teams (Rot, Blau). Antippen benennt sie um, möglich sind 2–4 Teams.
   - Oder „Jeder gegen jeden“ mit 3–10 Namen. Der eigene Name kommt aus `jb.profile`.
2. **Modus:** Stirn, Song-Tabu, Summen, Heiße Kartoffel oder **Mix** (wechselt jede Runde).
3. **Stapel:**
   - „Alle Hits“ (Standard) oder ein Thema wie 80er, Deutsch, Schlager oder Disney.
   - Dazu die Stufe: leicht, mittel, schwer.
4. **Übergabe-Bildschirm:**
   - „Team Blau ist dran – **Lisa** erklärt“.
   - Die Reihenfolge der Erklärer wechselt von selbst.
   - Großer Knopf „Bereit“.
5. **Runde:** 60 s (einstellbar: 45/60/90), oben ein dünner Zeitbalken, die letzten 5 s mit Ticken.
6. **Rundenergebnis:**
   - Liste der Karten mit ✓ / übersprungen.
   - **Antippen ändert das Ergebnis**, falls ein Kippen danebenging oder die Gruppe streitet.
   - Danach Zwischenstand.
7. **Ende:**
   - Nach x Runden pro Team (Standard 3) oder wenn ein Team zuerst 30 Punkte hat.
   - Siegerbild mit „Nochmal“ und „Teilen“ (Bild mit Punkten, kein Link nötig).

Pausieren geht jederzeit (Knopf oben). Beim Zurückkommen in die App ist die Runde pausiert.

---

## 3. Die Modi

### 3.1 Stirn (Interpret oder Song)
- Die Ratende hält das Handy **quer an die Stirn**. Die anderen erklären, ohne Titel oder Namen zu sagen.
- **Steuerung:**
  - Nach unten kippen = richtig (+1, grün, kurzer Ton).
  - Nach oben kippen = weiter (0, grau).
  - Danach muss das Handy erst wieder gerade sein, bevor die nächste Kippung zählt.
- **Ohne Bewegungssensor oder bei Wunsch:** linke Bildschirmhälfte = weiter, rechte = richtig.
- **Karten:** Song („Bohemian Rhapsody“) oder Interpret („Helene Fischer“). Darunter klein: Jahr, Genre-Symbol.
- Kleiner Zusatz: „Mit Pantomime“-Schalter, dann darf nur gespielt, nicht gesprochen werden.

### 3.2 Song-Tabu
- Erklärer sieht: **Titel + Interpret** und darunter **4 verbotene Wörter**.
  Das eigene Team rät, das andere Team schaut mit aufs Handy.
- **Knöpfe:**
  - **Richtig** (+1).
  - **Weiter** (max. 3 pro Runde, danach −1).
  - **Tabu!** (−1, darf das andere Team drücken).
- **Verbotene Wörter werden automatisch erzeugt** (siehe 4.3). Beispiel:

  ```
  ┌──────────────────────────────┐
  │   Atemlos durch die Nacht    │
  │        Helene Fischer        │
  │ ──────────────────────────── │
  │   ✕ Atemlos   ✕ Nacht        │
  │   ✕ Helene    ✕ Schlager     │
  │                              │
  │  [ Weiter ]  [ Tabu! ]  [ ✓ ]│
  └──────────────────────────────┘
  ```

### 3.3 Summen
- Wie Song-Tabu, aber **nur summen, pfeifen oder klopfen**. Kein Wort, kein Text.
- Nur Songs (keine Interpreten), nur Stapel mit bekannten Melodien (Stufe leicht/mittel).
- **+2 Punkte** pro Song, weil es schwerer ist; 90 s statt 60 s.

### 3.4 Heiße Kartoffel (jeder gegen jeden)
- Eine **versteckte Zeitbombe** (zufällig 25–70 s, man sieht keine Zeit, nur ein schneller werdendes Ticken).
- Das Handy zeigt eine Aufgabe. Wer sie gelöst hat, tippt „Geschafft“ und **reicht das Handy weiter**. Der Nächste bekommt eine neue Aufgabe.
- Wer das Handy hält, wenn es knallt, bekommt einen Minuspunkt. Nach 5 Bomben gewinnt, wer am wenigsten hat.
- **Aufgaben (wählbar oder gemischt):**
  - **Zeile singen:** Ein Wort („Liebe“, „Regen“, „Tanzen“, „Sommer“ …). Singe eine Liedzeile mit diesem Wort. Die Liedzeilen bringen die Spieler mit, wir speichern keine Texte.
  - **Musik-Kette:** Nenne einen Interpreten, der mit dem **letzten Buchstaben** des vorigen anfängt (Nena → ABBA → Adele …). Der Anfang kommt vom Spiel. Wiederholungen sind verboten, die Gruppe passt auf.
  - **Nenne 3:** „Nenne 3 Songs von Queen“ / „3 Songs mit einer Farbe im Titel“ / „3 Bands aus Schweden“.
- Wer falsch liegt, muss eine neue Aufgabe nehmen („Neue Aufgabe“ kostet Zeit, aber keine Punkte). Gestritten wird mündlich, das Spiel entscheidet nichts.

### 3.5 Mix
- Jede Runde ein anderer Modus (Stirn → Tabu → Summen → …).
- Der Übergabe-Bildschirm zeigt groß, was jetzt kommt.
- Heiße Kartoffel ist nicht dabei (anderer Spielaufbau).

---

## 4. Karten und Daten

### 4.1 Quellen (alles schon vorhanden)

| Quelle | Inhalt | Nutzen |
|---|---|---|
| `Hit-or-Miss/data/tracks.json` | 5 898 Songs, 2 856 Interpreten, Jahr, Genre, Bekanntheit `f` | Grundbestand, Interpreten-Karten |
| … davon mit `s` (Spotify-Streams) | 1 362 Songs mit über 1 Mrd. Streams | Stufe **leicht** (Schwerpunkt 2000–2020) |
| `Musik-Quiz/data/cats/*.json` | 19 Kategorien: 70s–20s, Deutschpop (281), Deutschrap (434), Schlager (519), NDW (57), Disney (73), ESC (147), Film (316), Rock, Rap, R&B, EDM, Latin … | **Themen-Stapel**, ältere Hits, deutsche Songs |

### 4.2 Stufen
- **leicht:**
  - Milliarden-Hits.
  - Songs, die in mindestens 2 Needle-Drop-Kategorien stehen.
  - Interpreten mit mindestens 4 Songs in der Liste (349 Stück).
- **mittel:** die Needle-Drop-Kategorien und alle Songs mit `f ≤ 300`.
- **schwer:** der Rest mit geprüftem Jahr (`q ≥ 1`).

`f` allein reicht nicht für die Stufe. Es misst die aktuelle Popularität bei Deezer: Neue Songs wie „STORM II“ sind dort „bekannt“, aber auf einer Party kennt sie keiner. Darum zählt bei leicht die Zahl der Streams und die Aufnahme in Kategorien.

### 4.3 Verbotene Wörter (Song-Tabu)

Das Skript erzeugt die verbotenen Wörter in dieser Reihenfolge, bis 4 zusammen sind:
1. **Wörter aus dem Titel**, wenn sie mindestens 4 Buchstaben haben und keine Füllwörter sind („the“, „and“, „durch“, „die“ fallen weg, „Nacht“ oder „Love“ bleiben).
2. **Teile des Interpreten-Namens** (Vor- und Nachname, Bandname ohne „The“).
3. **Mitwirkende** (`p`, z. B. „Rihanna“ bei einem Feature).
4. **Jahrzehnt** („Achtziger“) und **Genre** („Schlager“, „Rap“).
5. Aus `cards-fix.js` (siehe unten): bessere Wörter für die bekanntesten Songs, von Hand ergänzt.

Jahrzehnt und Genre werden mit `tx()` übersetzt; Titel und Namen bleiben, wie sie sind.

### 4.4 Wortlisten (Heiße Kartoffel)
- `data/words.<lang>.json`: je Sprache ca. 300 Wörter, die in Liedtexten oft vorkommen.
  Gepflegt von Hand, gibt es für de, en, fr, es, nb.
- `data/nenne3.<lang>.json`: ca. 150 „Nenne 3“-Aufgaben.
  Ein Teil wird aus den Daten erzeugt („Nenne 3 Songs von {Interpret mit mindestens 6 Songs}“).

### 4.5 Bauen
- `scripts/build-cards.js` (wie `build-data.js` bei Hit or Miss) schreibt `data/cards.json`:
  `{ v, built, songs: [{ t, a, y, g, lvl, decks: ['80s','de',…], taboo: [...] }], artists: [{ n, lvl, decks }] }`.
  Das sind etwa 300–400 KB und werden im Zwischenspeicher behalten (eigene `DATA_V` wie bei Gold Record).
- `scripts/cards-fix.js` enthält:
  - **gesperrte Karten** (zweideutige oder anstößige Titel, Doppelte),
  - **bessere Tabu-Wörter**,
  - **Stufe von Hand** für einzelne Karten.
- Neue Songs fließen ein, wenn das Skript neu läuft. Das passt zu `update-songs.js` (`--only pk`).

### 4.6 Keine Wiederholungen
- Das Gerät merkt sich die zuletzt gezogenen Karten (`pk.seen`, die letzten 600) und zieht diese erst wieder, wenn der Stapel leer ist.
- „Kenn ich nicht“ gibt es nicht als eigenen Knopf: Weiter reicht. Wird eine Karte auf demselben Gerät 3× übersprungen, kommt sie seltener.

---

## 5. Bildschirme

| Bildschirm | Inhalt |
|---|---|
| **Start** | Großer Knopf „Los“ (letzte Einstellung), darunter die 5 Modi als Karten, Einstellungen-Rädchen |
| **Spieler** | Teams oder Namen, „+ Spieler“, Wechsel Team ↔ jeder gegen jeden |
| **Stapel** | „Alle Hits“, Jahrzehnte, Deutsch, Schlager, Deutschrap, Rock, Disney, Film, ESC … und die Stufe (leicht/mittel/schwer) |
| **Übergabe** | Teamfarbe flächig, „Lisa erklärt“, Modus-Symbol, „Bereit“ |
| **Runde** | Karte im Vollbild. Bei Stirn **Querformat** mit riesiger Schrift, sonst Hochformat |
| **Rundenergebnis** | Liste mit ✓ / – (änderbar), Punkte der Runde, „Weiter“ |
| **Stand** | Balken je Team, wer als Nächstes dran ist |
| **Sieger** | Gewinner, Punkte, „Nochmal“ (gleiche Einstellungen), „Teilen“ (Bild) |
| **Einstellungen** | Rundenzeit, Rundenzahl, Weiter-Limit, Kippen an/aus, Spielregeln. Töne und Vibration nur in der Jukebox |

Kurze Regeln pro Modus beim ersten Mal als Karte vor der Runde, danach über „?“.

---

## 6. Technik

### Web (`Partykiste`, eigenes Repo, Kürzel `pk.`, lokal Port 8898)
- Aufbau wie die anderen Spiele: gemeinsame Dateien über `shared/games.json` + `share.js --write`.
- **Kippen:**
  - `DeviceOrientationEvent`. Auf dem iPhone braucht das eine Erlaubnis, die nur per Tipp angefragt werden kann. Darum fragt der Knopf „Bereit“ bei der ersten Stirn-Runde.
  - Erkennung über `beta`/`gamma` je nach Querformat-Richtung mit Schwellwert (±35°) und Rückkehr zur Mitte (±15°).
  - Ohne Erlaubnis gilt automatisch die Tipp-Steuerung.
- **Bildschirm bleibt an:** `navigator.wakeLock` während der Runde.
- **Querformat:** `screen.orientation.lock` geht auf dem iPhone nicht. Stattdessen die Ansicht drehen und den Hinweis „Handy quer halten“ zeigen.
- **Offline:** `sw.js` speichert `cards.json` und die Wortlisten mit.

### Native App (`Jukebox-App/ios/App/App/Partykiste/`)
- **Kippen:** SwiftUI mit **CoreMotion** (`CMMotionManager.deviceMotion`, Lage über die Schwerkraft). Das ist genauer als im Web und braucht keine Erlaubnis.
- **Bildschirm bleibt an:** `UIApplication.shared.isIdleTimerDisabled` während der Runde.
- **Querformat** nur für die Stirn-Runde erzwingen.
- **Haptik** über `JBHaptic` (richtig = kräftig, weiter = leicht, Bombe = lang).
- **Daten:** dieselbe `data/cards.json` online, Kopie in der App für offline. Gleiche Speicher-Schlüssel wie im Web.
- **Gestaltungsregeln** aus `Jukebox-App/CLAUDE.md`:
  - Glas nur für Knöpfe.
  - Rückfragen („Spiel beenden?“) in der Mitte.
  - Keine feste Kopfzeile.
- Später möglich: **Vorlesen der Aufgabe** (AVSpeechSynthesizer) bei Heiße Kartoffel und eine Siri-Kurzbefehl-Verknüpfung „Partykiste starten“.

### Speicher und Abgleich

| Schlüssel | Inhalt | `RULES` in `sync.js` |
|---|---|---|
| `pk.settings` | Modus, Stapel, Stufe, Zeit, Runden, Kippen | latest |
| `pk.players` | zuletzt benutzte Team- und Spielernamen | latest |
| `pk.seen` | zuletzt gezogene Karten | nicht abgleichen (pro Gerät) |
| `pk.stats` | Spiele, Runden, erratene Karten je Modus | device |

Keine Bestenliste: Ergebnisse einer Party sind nicht vergleichbar. Möglich sind aber Erfolge (z. B. „10 Karten in einer Runde“, „Bombe 5× überlebt“) und eine Statistik in der Jukebox.

---

## 7. Umfang und Reihenfolge

| Schritt | Inhalt | Aufwand |
|---|---|---|
| **1. Web-Grundversion** | `build-cards.js`, Stapel und Stufen, Teams, **Stirn** (Kippen + Tippen) und **Song-Tabu**, Rundenergebnis, Sieger | 1–2 Sitzungen |
| **2. Rest der Modi** | **Summen**, **Heiße Kartoffel** (Zeile singen, Musik-Kette, Nenne 3), **Mix**, Wortlisten in 5 Sprachen | 1 Sitzung |
| **3. Native Version** | SwiftUI nach Vorlage der anderen Spiele, CoreMotion, Haptik, offline | 1–2 Sitzungen |
| **4. Feinschliff** | Erfolge, Statistik in der Jukebox, Kachel in `apps.json`, `cards-fix.js` mit Testern pflegen | laufend |

Testen geht nur mit echtem Handy in der Hand. Kippen und Querformat lassen sich im Simulator kaum prüfen. Darum früh eine TestFlight-Version an die Tester.

---

## 8. Offene Fragen

1. **Name:** „Partykiste“ ist der Arbeitstitel. Alternativen: „Hausparty“, „Stirnrunzeln“, „Lauter!“.
2. **Erst Web oder gleich nativ?** Vorschlag: Web zuerst (schnell an alle), dann nativ. Das Kippen ist nativ deutlich besser.
3. **Hörprobe zur Auflösung?** Nach der Runde einen Song kurz anspielen, wäre ein schöner Moment. Das hängt an der offenen Deezer-Frage, darum vorerst nicht.
4. **Anstößige Titel:** Einige Rap- und Ballermann-Titel sind derb. Vorschlag: ein Schalter „Familienmodus“ (Standard an), der diese Karten ausblendet. Die Liste kommt in `cards-fix.js`.
5. **Sprache der Karten:** Titel bleiben im Original. Die Wortlisten sind je Sprache eigene Listen und nicht übersetzt, damit sie zu Liedern in dieser Sprache passen.
