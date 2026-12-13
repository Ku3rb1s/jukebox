// pinorama – anonyme Schwierigkeit (Paket 6, Geo-App/DATEN.md 3.3, 13.12.2026)
// POST /geo/stat  { r: [[Ort-Id, Klasse], …] }  höchstens 10 Paare je Runde. Klasse = Abstand des Tipps:
//   0: < 25 km · 1: < 50 · 2: < 100 · 3: < 200 · 4: < 400 · 5: < 800 · 6: < 1.600 · 7: < 3.200 · 8: weiter
// Gespeichert wird nur je Woche und Ort, wie oft jede Klasse vorkam (Tabelle geo_stat) – kein Name, kein Konto, keine Geräte-Kennung,
// keine Uhrzeit. Die IP geht nur als tägliche Prüfsumme in die Bremse (Tabelle limits, wie überall im Worker), nicht in geo_stat.
// GET /geo/diff  Summe der letzten 12 Wochen je Ort mit mindestens 20 Antworten: { v, weeks, from, items: { id: [b0 … b8] } }.
// Die Schwierigkeit rechnet Geo/scripts/difficulty.js daraus (Startwert gewichtet mit 30 Antworten).
export const STAT_WEEKS = 12;
const PER_DAY = 300;                 // Runden je Anschluss und Tag
const MIN_N = 20;                    // darunter zählt der Ort in /geo/diff nicht
const ID_RE = /^[A-Za-z0-9-]{1,60}$/;
const COLS = ['b0', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8'];

/** Montag der laufenden Woche (UTC) als JJJJ-MM-TT */
export function statWeek(t = Date.now()) {
  const d = new Date(t); d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
}

export async function geoStat(path, request, env, { ipKey, bump }) {
  const out = (o, status = 200, cache = 'no-store') => new Response(JSON.stringify(o), { status, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': cache } });
  if (path === '/geo/diff') {
    if (request.method !== 'GET') return out({ error: 'method' }, 405);
    const from = statWeek(Date.now() - (STAT_WEEKS - 1) * 7 * 864e5);
    const { results } = await env.DB.prepare(`SELECT id, ${COLS.map(c => `SUM(${c}) AS ${c}`).join(', ')} FROM geo_stat WHERE week >= ? GROUP BY id
      HAVING ${COLS.map(c => `SUM(${c})`).join(' + ')} >= ?`).bind(from, MIN_N).all();
    const items = {};
    for (const r of results || []) items[r.id] = COLS.map(c => r[c] || 0);
    return out({ v: 1, weeks: STAT_WEEKS, from, items }, 200, 'public, max-age=3600');
  }
  if (path !== '/geo/stat') return out({ error: 'not found' }, 404);
  if (request.method !== 'POST') return out({ error: 'method' }, 405);
  const text = await request.text();
  if (text.length > 2000) return out({ error: 'too large' }, 413);
  let body; try { body = JSON.parse(text); } catch { return out({ error: 'bad json' }, 400); }
  const seen = new Set(), pairs = [];
  for (const p of Array.isArray(body?.r) ? body.r : []) {
    if (!Array.isArray(p) || !ID_RE.test(p[0]) || !Number.isInteger(p[1]) || p[1] < 0 || p[1] > 8 || seen.has(p[0])) continue;
    seen.add(p[0]); pairs.push(p);
    if (pairs.length >= 10) break;
  }
  if (!pairs.length) return out({ error: 'empty' }, 400);
  if (await bump(env, 'gst:' + (await ipKey(request, env)).slice(0, 28)) > PER_DAY) return out({ error: 'limit' }, 429);
  const week = statWeek();
  await env.DB.batch(pairs.map(([id, c]) => env.DB.prepare(
    `INSERT INTO geo_stat (week, id, ${COLS[c]}) VALUES (?, ?, 1) ON CONFLICT(week, id) DO UPDATE SET ${COLS[c]} = ${COLS[c]} + 1`).bind(week, id)));
  return out({ ok: true });
}

/** für den täglichen Zeitplan: Wochen älter als STAT_WEEKS + 1 löschen */
export async function geoStatCleanup(env) {
  await env.DB.prepare('DELETE FROM geo_stat WHERE week < ?').bind(statWeek(Date.now() - STAT_WEEKS * 7 * 864e5)).run();
}
