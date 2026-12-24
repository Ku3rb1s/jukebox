// Geo-Spiel (pinorama) – Polarlicht-Karte: GET /geo/aurora liefert die aktuelle OVATION-Vorhersage von NOAA unverändert weiter.
// Die App fragt NOAA nie selbst: NOAA sieht nur diesen Server. Die Anfrage dorthin wird neu gebaut, ohne Kopfzeilen oder Adresse des Spielers,
// gespeichert wird nichts über ihn. Eine Antwort gilt 30 min (im Speicher des Workers und im Zwischenspeicher von Cloudflare);
// ist NOAA nicht erreichbar, bis zu 6 h die letzte. Nicht ausgepackt (rund 900 KB JSON kosteten zu viel Rechenzeit), nur kurz geprüft.
const SOURCE = 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json';
const FRESH = 30 * 60e3, STALE = 6 * 3600e3, MAX = 4e6, WAIT = 10e3;
let last = null;        // { body: ArrayBuffer, at }

async function load(get, now) {
  const r = await get(SOURCE, { headers: { Accept: 'application/json' }, cf: { cacheTtl: FRESH / 1e3, cacheEverything: true }, signal: AbortSignal.timeout(WAIT) });
  if (!r.ok) throw new Error('noaa ' + r.status);
  const body = await r.arrayBuffer();
  if (body.byteLength > MAX || !new TextDecoder().decode(body.slice(0, 2000)).includes('"coordinates"')) throw new Error('noaa format');
  last = { body, at: now };
}
export async function geoAurora(request, get = fetch, now = Date.now()) {
  const head = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
  const fail = (error, status) => new Response(JSON.stringify({ error }), { status, headers: { ...head, 'Cache-Control': 'no-store' } });
  if (request.method !== 'GET') return fail('method', 405);
  if (!last || now - last.at > FRESH) {
    try { await load(get, now); } catch { if (!last || now - last.at > STALE) return fail('source', 502); }
  }
  return new Response(last.body, { headers: { ...head, 'Cache-Control': 'public, max-age=900' } });
}
