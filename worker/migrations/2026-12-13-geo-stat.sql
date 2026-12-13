-- pinorama: anonyme Schwierigkeit (geo-stat.js) – vor dem Deploy einmal: npx wrangler d1 execute jukebox-sync --remote --file migrations/2026-12-13-geo-stat.sql
CREATE TABLE IF NOT EXISTS geo_stat (
  week TEXT NOT NULL,
  id TEXT NOT NULL,
  b0 INTEGER NOT NULL DEFAULT 0, b1 INTEGER NOT NULL DEFAULT 0, b2 INTEGER NOT NULL DEFAULT 0,
  b3 INTEGER NOT NULL DEFAULT 0, b4 INTEGER NOT NULL DEFAULT 0, b5 INTEGER NOT NULL DEFAULT 0,
  b6 INTEGER NOT NULL DEFAULT 0, b7 INTEGER NOT NULL DEFAULT 0, b8 INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (week, id)
);
