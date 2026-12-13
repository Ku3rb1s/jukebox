// Geo-Spiel (pinorama) – Inhalts-Pakete (Paket 7, Geo-App/DATEN.md 2.4, 13.12.2026): neue Orte ohne App-Update.
//   GET /geo/content/manifest      → { v: 1, files: { pool: { dv, sha256, bytes }, special, water, islands, deserts } }
//   GET /geo/content/<name>.json   → die Datei, Byte für Byte wie in Geo/data/ (SHA-256 über genau diese Bytes)
// Daten: geo-content.json, gebaut mit `node scripts/build-worker-content.js` im Ordner Geo (beim Hochladen eingebunden) – live wird
// ein neuer Stand also erst mit dem Hochladen des Workers. Die App (ContentFiles.swift) prüft jede Datei selbst (Größe, Prüfsumme,
// Format, keine Id fehlt) und nimmt sie erst beim nächsten Start; ohne Antwort nimmt sie die eingebauten Daten.
// Öffentlich, ohne Origin-Prüfung (wie geo-daily.js): es gibt nichts Geheimes, nur Daten, kein Code.
import C from './geo-content.json';

export function geoContent(path, request) {
  const head = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8' };
  const out = (body, status = 200, cache = 'no-store') => new Response(body, { status, headers: { ...head, 'Cache-Control': cache } });
  if (request.method !== 'GET' && request.method !== 'HEAD') return out('{"error":"method"}', 405);
  if (path === '/geo/content/manifest') return out(JSON.stringify({ v: C.v, files: C.files }), 200, 'public, max-age=300');
  const m = path.match(/^\/geo\/content\/([a-z]{1,20})\.json$/);
  const text = m && C.data?.[m[1]];
  if (!text) return out('{"error":"not found"}', 404);
  return out(text, 200, 'public, max-age=3600');
}
