// Geo-Spiel (pinorama) – Ein-/Ausschalter je Funktion ohne App-Update (Startvorbereitung, 13.12.2026).
//   GET /geo/flags  → { v: 1, on: { tour: true, clock: true, … } }   nur bekannte Namen; fehlt ein Name, gilt die Liste in der App
// Die App (Features.swift) hat eine eigene Liste als Standard und überschreibt sie nur mit Werten von hier (Cache 6 h auf dem Gerät).
// Öffentlich, ohne Origin-Prüfung (wie geo-daily.js / geo-content.js): nur Schalter, nichts Geheimes. Ändern = geo-flags.json + Worker hochladen.
import F from './geo-flags.json';

export function geoFlags(path, request) {
  const head = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' };
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('{"error":"method"}', { status: 405, headers: head });
  return new Response(JSON.stringify(F), { headers: head });
}
