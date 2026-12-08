// Geo-Spiel (Pinorama) – Daily als Datei: GET /geo/daily/JJJJ-MM-TT liefert die fünf Runden des Tages.
// Das Geo-Repo ist privat (GitHub Pages liefert keine Tagesdatei aus), darum kommt sie vom Worker.
// Daten: geo-daily.json, gebaut mit `node scripts/build-daily.js` im Ordner Geo (beim Hochladen eingebunden).
// Antwort wie die Tagesdateien der Jukebox-Spiele: { v: 1, game: 'geo', day, no, items: [{ type: 'pin'|'draw', id }] } –
// die IDs verweisen auf data/pool.json; Web und App lösen sie selbst auf und rechnen ohne Antwort wie bisher selbst.
// Nur gestern bis morgen (UTC) – so lässt sich das Daily nicht für Wochen im Voraus abrufen (mit Ortszeit liegt „heute“
// überall in diesem Fenster). Öffentlich, ohne Origin-Prüfung: die native App schickt keinen Origin, es gibt nichts Geheimes.
import DAILY from './geo-daily.json';

const DAY = 864e5;
export function geoDaily(path, request) {
  const head = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
  const out = (o, status = 200, cache = 'no-store') => new Response(JSON.stringify(o), { status, headers: { ...head, 'Cache-Control': cache } });
  if (request.method !== 'GET') return out({ error: 'method' }, 405);
  const m = path.match(/^\/geo\/daily\/(\d{4}-\d\d-\d\d)$/);
  if (!m) return out({ error: 'not found' }, 404);
  const day = m[1], t = Date.parse(day + 'T12:00:00Z');
  if (!Number.isFinite(t) || Math.abs(t - Date.now()) > 1.5 * DAY) return out({ error: 'day' }, 403);
  const rounds = DAILY.days?.[day];
  if (!rounds) return out({ error: 'missing' }, 404);
  const no = Math.round((t - Date.parse(DAILY.start + 'T12:00:00Z')) / DAY) + 1;
  // Themen-Woche (KONZEPT 6e C, ergänzt 8.12.2026): `week` = { start (Montag), theme, task }, die Runde des Wochenthemas trägt `w: 1`.
  // Ältere Web-/App-Stände lesen nur type/id und übersehen beides.
  const mon = new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10), wk = DAILY.weeks?.[mon];
  const items = rounds.map(([type, id, w]) => (w === 'w' ? { type, id, w: 1 } : { type, id }));
  // eine Stunde im Zwischenspeicher – ein Tag ändert sich nach dem Bauen nicht mehr
  return out({ v: DAILY.v, game: 'geo', day, no, items, ...(wk ? { week: { start: mon, theme: wk.theme, task: wk.task } } : {}) }, 200, 'public, max-age=3600');
}
