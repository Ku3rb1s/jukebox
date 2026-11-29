-- Öffentliche Kennung je Spieler direkt nachschlagbar (Melden). Einmalig:
--   npx wrangler d1 execute jukebox-sync --remote --file migrations/2026-11-29-player-pid.sql
ALTER TABLE lb_player ADD COLUMN pid TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS lb_player_pid ON lb_player(pid);
CREATE INDEX IF NOT EXISTS lb_streak_day ON lb_streak(game, day);
