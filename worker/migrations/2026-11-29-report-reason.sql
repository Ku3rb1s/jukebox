-- Grund einer Meldung (Bestenliste). Einmalig: npx wrangler d1 execute jukebox-sync --remote --file migrations/2026-11-29-report-reason.sql
ALTER TABLE lb_report ADD COLUMN reason TEXT NOT NULL DEFAULT 'other';
