-- Ein Eintrag pro Code. id = Prüfsumme des Codes (der Code selbst kommt nie zum Server),
-- data = im Browser verschlüsselter Block, rev = Versionszähler gegen gleichzeitiges Überschreiben.
CREATE TABLE IF NOT EXISTS sync (
  id TEXT PRIMARY KEY,
  rev INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sync_updated ON sync(updated);

-- Zähler für neue Codes pro Anschluss und Tag. k = Prüfsumme aus IP + geheimem Schlüssel + Datum (keine IP gespeichert).
CREATE TABLE IF NOT EXISTS limits (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  day TEXT NOT NULL
);

-- Bestenliste der Tages-Challenges (freiwillig, nur mit Code). Anders als der Abgleich ist das öffentlich:
-- Name, Emoji und Punkte sind für alle sichtbar. id = dieselbe Prüfsumme wie in sync (wird nie herausgegeben).
CREATE TABLE IF NOT EXISTS lb_player (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL,
  updated INTEGER NOT NULL,
  pid TEXT                 -- öffentliche Kennung (Melden/Ausblenden), aus der Prüfsumme abgeleitet
);
CREATE TABLE IF NOT EXISTS lb_score (
  id TEXT NOT NULL,
  game TEXT NOT NULL,
  day TEXT NOT NULL,
  score INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (id, game, day)
);
CREATE INDEX IF NOT EXISTS lb_score_day ON lb_score(game, day, score);

-- Highscores (Allzeit-Rekorde) je Spiel und Kategorie (z. B. Older or Newer „normal.show“). Gespeichert wird nur der höchste Wert.
CREATE TABLE IF NOT EXISTS lb_high (
  id TEXT NOT NULL,
  game TEXT NOT NULL,
  cat TEXT NOT NULL,
  score INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (id, game, cat)
);
CREATE INDEX IF NOT EXISTS lb_high_cat ON lb_high(game, cat, score);

-- Aktuelle Serie der Tages-Challenge je Spiel. day = wann zuletzt gemeldet (ältere Einträge werden nicht gezeigt).
CREATE TABLE IF NOT EXISTS lb_streak (
  id TEXT NOT NULL,
  game TEXT NOT NULL,
  streak INTEGER NOT NULL,
  day TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (id, game)
);
CREATE INDEX IF NOT EXISTS lb_streak_day ON lb_streak(game, day);
-- lb_player.pid: Index nur per Migration (migrations/2026-11-29-player-pid.sql), weil ältere Datenbanken die Spalte erst bekommen

-- Gemeldete Namen der Bestenliste. reporter = 'c:' + Prüfsumme (Mitspieler) oder 'i:' + Anschluss-Prüfsumme (täglich neu).
-- Ab 3 Meldungen seit der letzten Namensänderung (lb_player.updated) wird der Name ausgeblendet. Austreten löscht die Meldungen.
CREATE TABLE IF NOT EXISTS lb_report (
  target TEXT NOT NULL,
  reporter TEXT NOT NULL,
  at INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT 'other',   -- insult | inappropriate | spam | other
  PRIMARY KEY (target, reporter)
);
-- Bestehende Datenbank: Spalte einmalig nachrüsten (siehe worker/migrations/2026-11-29-report-reason.sql)

-- Passkeys (freiwillig): schließen den Code auf. wrapped = der Code, im Browser mit dem PRF-Geheimnis des Passkeys verschlüsselt –
-- ohne den Passkey wertlos. public_key = öffentlicher Schlüssel des Passkeys (SPKI, Base64) zum Prüfen der Anmeldung.
-- id = Prüfsumme des Codes wie in sync (für Liste/Löschen und zum Aufräumen). wrapped = '' → ausstehend (Einrichten noch nicht
-- bestätigt; nach 30 Tagen gelöscht).
CREATE TABLE IF NOT EXISTS passkey (
  cred TEXT PRIMARY KEY,
  id TEXT NOT NULL,
  public_key TEXT NOT NULL,
  alg INTEGER NOT NULL,
  wrapped TEXT NOT NULL,
  label TEXT NOT NULL,
  created INTEGER NOT NULL,
  used INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS passkey_id ON passkey(id);

-- Ausgestellte Passkey-Herausforderungen: jede gilt nur einmal (c = Zufallsteil), abgelaufene löscht der Zeitplan.
CREATE TABLE IF NOT EXISTS pk_challenge (
  c TEXT PRIMARY KEY,
  exp INTEGER NOT NULL
);

-- Umzug auf die langsame Prüfsumme (v2, PBKDF2 auf dem Gerät): alte Prüfsumme → neue, 30 Tage lang als Weiterleitung für
-- Geräte, die noch nicht aktualisiert sind. Danach gelöscht (die alte, schnell zu berechnende Prüfsumme soll nicht liegen bleiben).
CREATE TABLE IF NOT EXISTS sync_alias (
  old TEXT PRIMARY KEY,
  new TEXT NOT NULL,
  until INTEGER NOT NULL
);

-- pinorama: Spielernamen für die Game-Center-Bestenliste (geo-names.js, 12.12.2026). Nur mit Zustimmung in der App, geschrieben nur
-- mit gültiger Game-Center-Identitätssignatur. pid = teamPlayerID, updated = letzte Namensänderung (Meldungen davor zählen nicht),
-- seen = zuletzt gesendet (nach 400 Tagen gelöscht).
CREATE TABLE IF NOT EXISTS geo_name (
  pid TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL,
  color INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  seen INTEGER NOT NULL
);
-- Meldungen: je Anschluss (tägliche Prüfsumme) einmal je Name; ab 3 seit der letzten Änderung ausgeblendet, nach 90 Tagen gelöscht
CREATE TABLE IF NOT EXISTS geo_name_report (
  pid TEXT NOT NULL,
  reporter TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (pid, reporter)
);

-- pinorama: anonyme Schwierigkeit (geo-stat.js, 13.12.2026). Je Woche (Montag, UTC) und Ort die Zahl der Tipps je Abstandsklasse
-- (b0 < 25 km … b8 > 3.200 km). Keine Spieler, keine Geräte, keine Zeiten. Nach 13 Wochen gelöscht.
CREATE TABLE IF NOT EXISTS geo_stat (
  week TEXT NOT NULL,
  id TEXT NOT NULL,
  b0 INTEGER NOT NULL DEFAULT 0, b1 INTEGER NOT NULL DEFAULT 0, b2 INTEGER NOT NULL DEFAULT 0,
  b3 INTEGER NOT NULL DEFAULT 0, b4 INTEGER NOT NULL DEFAULT 0, b5 INTEGER NOT NULL DEFAULT 0,
  b6 INTEGER NOT NULL DEFAULT 0, b7 INTEGER NOT NULL DEFAULT 0, b8 INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (week, id)
);
