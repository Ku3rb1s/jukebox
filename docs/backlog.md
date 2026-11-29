# Backlog – Ideen für neue Spiele

Stand: 29.11.2026. Reihenfolge = grobe Priorität. Konzept zu „Encore“: `docs/encore-konzept.md`.

## In Arbeit / als Nächstes

- **Encore** – Ablege-Kartenspiel mit Song-Karten (Konzept fertig, siehe `encore-konzept.md`)

## Vorgemerkt

### Intro-Duell
- Zwei Handys (oder mehr), derselbe Ausschnitt startet gleichzeitig – wer zuerst richtig tippt, gewinnt die Runde.
- Needle Drop als Live-Duell: gleiche Stufen (0,1 s, 0,5 s …), Antwort über die vorhandene Songsuche.
- Nutzt die Lobby (Firebase) wie Musik-Bingo; Startzeit über die Server-Uhr (`serverTimeOffset`), damit beide gleichzeitig hören.
- Modi: 1 gegen 1, „König des Hügels“ (Sieger bleibt), schnelle Revanche.
- Aufwand: mittel.

### Schätz-Runde
- „Wie viele Milliarden Streams hat Bohemian Rhapsody?“, „In welchem Jahr …?“, „Wie lang ist der Song?“
- Alle schätzen am Handy, wer am nächsten liegt, bekommt Punkte; Partyspiel über die Lobby, solo als Tagesrunde.
- Daten sind da: Streams (`billions.json`), geprüfte Jahre, Länge von Deezer.
- Aufwand: klein bis mittel.

## Weitere Ideen (noch nicht entschieden)

- **Musik-Stadt-Land-Fluss** – Buchstabe, Spalten (Song, Interpret, deutscher Song, Band …), Prüfung über die Songsuche, Rest per Abstimmung. Lobby + Solo + Tages-Buchstabe.
- **Wer ist's?** – tägliches Interpreten-Rätsel mit Hinweisen (Jahrzehnt, Genre, Land, Solo/Band); braucht Interpreten-Daten aus MusicBrainz.
- **Song-Kette** – nächster Titel beginnt mit dem letzten Buchstaben des vorigen; Prüfung über die Songsuche.

## Bewusst nicht

- Songtext-Spiele (Texte urheberrechtlich geschützt, keine freie Quelle).
- Songs auf einer Zeitleiste einsortieren (zu nah an bestehenden Kaufspielen; Older or Newer ist unsere Variante).

## Lobby-Technik – Entscheidung (29.11.2026)

- **Musik-Bingo bleibt bei Firebase** (läuft, 100 Plätze reichen mit der Trennung beim Verlassen).
- **Neue Lobby-Spiele (Encore, Intro-Duell, Schätz-Runde) laufen über Cloudflare Durable Objects** im vorhandenen
  Worker `jukebox-sync`: ein Raum = ein Durable Object, Handys per WebSocket (Hibernation-API, damit wartende
  Verbindungen nichts kosten). Kostenlos im Workers-Free-Tarif (100.000 Anfragen/Tag, eingehende WebSocket-Nachrichten
  zählen 1/20, ausgehende gar nicht; nur SQLite-Speicher). Wird ein Tageslimit erreicht, scheitern nur weitere Anfragen
  bis 00:00 UTC – nichts wird für den Monat abgeschaltet. Keine feste Grenze von 100 gleichzeitigen Spielern.
- Vorteil zusätzlich: Der Server kann Regeln prüfen und Verdecktes hüten (Encore-Hände), kein Google-Konto/Firebase-SDK nötig.
- Später, wenn das gut läuft: Bingo umziehen, dann fällt Firebase weg.
- Peer-to-peer (WebRTC) bewusst nicht: braucht trotzdem einen Vermittler, im Mobilfunk oft einen kostenpflichtigen
  TURN-Server, und das Spiel bricht ab, sobald das Gastgeber-Handy gesperrt wird.
- Vor dem Bauen die aktuellen Grenzen nachlesen: developers.cloudflare.com/durable-objects/platform/limits und /pricing.

## Lobby-Kapazität (Firebase) – Musik-Bingo

- Alle Lobby-Spiele teilen sich die Realtime Database `musik-bingo-ku3rb1s` (Spark = kostenlos).
- **Grenze ist die Zahl gleichzeitiger Verbindungen: 100** (nicht erhöhbar). Jedes Gerät in einer Lobby = 1 Verbindung
  (Spielleiter, jeder Mitspieler, Fernseher). Darüber werden neue Verbindungen abgelehnt, laufende Spiele laufen weiter.
- Datenmenge ist kein Engpass: Bingo-Abend mit 10 Spielern ≈ 1 MB Download, Spark erlaubt 10 GB/Monat (≈ 10.000 Abende).
  Achtung: Wird ein Monatslimit überschritten, schaltet Firebase die Datenbank bis Monatsende ab.
- Mehr Platz: Blaze-Tarif (zahlen nach Verbrauch, bei uns Cent-Beträge) → 200.000 Verbindungen je Datenbank,
  Budget-Warnung setzen. Alternative ohne Kosten: je Spiel ein eigenes Firebase-Projekt (je 100 Verbindungen).
- Erledigt (29.11.2026): Die App trennt die Verbindung 2 s nach dem Verlassen von Bingo (`MBFirebase.disconnect()`)
  und verbindet beim nächsten Öffnen neu – sie belegt keinen Platz mehr, solange niemand spielt.
  Neue Lobby-Spiele in der App genauso: beim Verlassen trennen.
