// pinorama – Spielernamen für die Game-Center-Bestenliste (Nutzer 12.12.2026: „der ingame gewählte Name soll auch bei den anderen stehen“).
// Nur wer in der App zustimmt, schickt Name + Emoji + Farbe; gespeichert unter der teamPlayerID von Game Center.
// Wer schreibt, muss beweisen, dass er dieser Spieler ist: Game-Center-Identitätssignatur
// (GKLocalPlayer.fetchItems(forIdentityVerificationSignature:)), geprüft mit Apples öffentlichem Schlüssel.
//
//   POST /geo/name         { pid, name, emoji, color, sig }   speichern/ändern (Name durch den Namensfilter der Bestenliste)
//   POST /geo/name/delete  { pid, sig }                       löschen (Schalter aus)
//   POST /geo/names        { ids: [pid, …] }                  lesen, höchstens 100; gemeldete Namen (≥ 3 Anschlüsse) fehlen
//   POST /geo/name/report  { pid }                            melden (je Anschluss und Tag einmal je Name)
//   sig = { url, sig, salt, ts }  (url, sig, salt Base64 bzw. Adresse, ts = Zeitstempel ms)
//
// Tabellen in schema.sql (geo_name, geo_name_report). Nach 13 Monaten ohne Änderung löscht der Zeitplan den Namen.

const BUNDLE = 'app.pinorama';
const SIG_AGE = 15 * 60e3;          // Signatur höchstens 15 min alt
const HIDE_AT = 3;                  // so viele Meldungen (verschiedene Anschlüsse) seit der letzten Änderung → ausgeblendet
const KEEP = 400 * 864e5;           // Namen ohne Änderung so lange aufheben
const keys = new Map();             // öffentliche Schlüssel je Adresse (im Speicher des Workers)

const b64 = s => Uint8Array.from(atob(String(s || '')), c => c.charCodeAt(0));
const okPid = p => typeof p === 'string' && /^[A-Za-z0-9:._-]{4,80}$/.test(p);

// Kleinster DER-Leser: aus einem X.509-Zertifikat das SubjectPublicKeyInfo (Rohbytes) holen
function der(buf, at) {
  const tag = buf[at]; let len = buf[at + 1], off = at + 2;
  if (len & 0x80) { const n = len & 0x7f; len = 0; for (let i = 0; i < n; i++) len = len * 256 + buf[off + i]; off += n; }
  return { tag, start: at, body: off, end: off + len };
}
export function spkiOf(cert) {
  const c = der(cert, 0), tbs = der(cert, c.body);
  let p = tbs.body;
  if (cert[p] === 0xa0) p = der(cert, p).end;                       // Version (optional)
  for (let i = 0; i < 5; i++) p = der(cert, p).end;                  // Seriennummer, Algorithmus, Aussteller, Gültigkeit, Inhaber
  const s = der(cert, p);
  return cert.slice(s.start, s.end);
}
async function appleKey(url) {
  if (keys.has(url)) return keys.get(url);
  const r = await fetch(url, { cf: { cacheTtl: 86400 } });
  if (!r.ok) throw new Error('key');
  const k = await crypto.subtle.importKey('spki', spkiOf(new Uint8Array(await r.arrayBuffer())), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  keys.set(url, k);
  return k;
}
/** stimmt die Signatur für diesen Spieler? (teamPlayerID + Bundle-ID + Zeitstempel als UInt64 big-endian + Salz) */
export async function verifyGC(pid, s, now = Date.now(), keyFor = appleKey) {
  if (!s || typeof s !== 'object') return false;
  let u; try { u = new URL(String(s.url)); } catch { return false; }
  if (u.protocol !== 'https:' || !/(^|\.)apple\.com$/.test(u.hostname)) return false;   // Schlüssel nur von Apple
  const ts = Number(s.ts);
  if (!Number.isSafeInteger(ts) || Math.abs(now - ts) > SIG_AGE) return false;
  let salt, sig; try { salt = b64(s.salt); sig = b64(s.sig); } catch { return false; }
  if (salt.length > 64 || sig.length > 1024) return false;
  const a = new TextEncoder().encode(pid), b = new TextEncoder().encode(BUNDLE), t = new Uint8Array(8);
  new DataView(t.buffer).setBigUint64(0, BigInt(ts));
  const data = new Uint8Array(a.length + b.length + 8 + salt.length);
  data.set(a, 0); data.set(b, a.length); data.set(t, a.length + b.length); data.set(salt, a.length + b.length + 8);
  try { return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', await keyFor(u.href), sig, data); } catch { return false; }
}

export async function geoNames(path, request, env, { cleanName, ipKey, bump }) {
  const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return out({ error: 'method' }, 405);
  const text = await request.text();
  if (text.length > 6000) return out({ error: 'too large' }, 413);
  let body; try { body = JSON.parse(text); } catch { return out({ error: 'bad json' }, 400); }
  if (!body || typeof body !== 'object') return out({ error: 'bad json' }, 400);
  const now = Date.now();

  if (path === '/geo/names') {
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter(okPid))].slice(0, 100) : [];
    if (!ids.length) return out({ names: {} });
    const rows = await env.DB.prepare(`SELECT pid, name, emoji, color FROM geo_name n WHERE pid IN (${ids.map(() => '?').join(',')})
      AND (SELECT COUNT(*) FROM geo_name_report r WHERE r.pid = n.pid AND r.at > n.updated) < ?`).bind(...ids, HIDE_AT).all();
    const names = {};
    for (const r of rows.results || []) names[r.pid] = { n: r.name, e: r.emoji, c: r.color };
    return out({ names });
  }
  if (!okPid(body.pid)) return out({ error: 'pid' }, 400);
  const pid = body.pid;

  if (path === '/geo/name/report') {
    const ip = await ipKey(request, env);
    try { if (await bump(env, 'gnr:' + ip.slice(0, 28)) > 20) return out({ error: 'limit' }, 429); } catch {}
    await env.DB.prepare('INSERT OR IGNORE INTO geo_name_report (pid, reporter, at) VALUES (?, ?, ?)').bind(pid, ip, now).run();
    return out({ ok: true });
  }
  if (path === '/geo/name' || path === '/geo/name/delete') {
    if (!await verifyGC(pid, body.sig, now)) return out({ error: 'sig' }, 403);
    if (path === '/geo/name/delete') {
      await env.DB.batch([env.DB.prepare('DELETE FROM geo_name WHERE pid = ?').bind(pid), env.DB.prepare('DELETE FROM geo_name_report WHERE pid = ?').bind(pid)]);
      return out({ ok: true });
    }
    const name = cleanName(body.name);
    if (!name) return out({ error: 'name' }, 400);
    const e = [...String(body.emoji || '')].slice(0, 8).join('');
    const emoji = /^(?:\p{Extended_Pictographic}|‍|️|[\u{1F3FB}-\u{1F3FF}])+$/u.test(e) && /\p{Extended_Pictographic}/u.test(e) ? e : '';
    const color = Number.isInteger(body.color) && body.color >= 0 && body.color < 64 ? body.color : 0;
    // Name unverändert: Meldungen bleiben gültig (sonst könnte man sie durch erneutes Senden löschen)
    const old = await env.DB.prepare('SELECT name, updated FROM geo_name WHERE pid = ?').bind(pid).first();
    const updated = old && old.name === name ? old.updated : now;
    await env.DB.prepare('INSERT INTO geo_name (pid, name, emoji, color, updated, seen) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(pid) DO UPDATE SET name = excluded.name, emoji = excluded.emoji, color = excluded.color, updated = excluded.updated, seen = excluded.seen')
      .bind(pid, name, emoji, color, updated, now).run();
    return out({ ok: true, name });
  }
  return out({ error: 'not found' }, 404);
}

/** für den täglichen Zeitplan: lange nicht mehr gesendete Namen und alte Meldungen löschen */
export async function geoNamesCleanup(env) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM geo_name WHERE seen < ?').bind(now - KEEP),
    env.DB.prepare('DELETE FROM geo_name_report WHERE at < ?').bind(now - 90 * 864e5),
  ]);
}
