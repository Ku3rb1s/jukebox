// Geo-Spiel (Arbeitstitel Pinfall) – Party-Raum: ein Durable Object je Raum (WebSocket mit Hibernation-API).
// Aufgebaut wie BingoRoom (bingo-room.js): kleine Baumstruktur, set/upd, Prüfregeln, gleiche Bremsen.
//
// Anders als bei Bingo:
//   - Die richtige Antwort kennt nur der Host (sein Gerät). Er schreibt sie erst bei der Auflösung (ans, zusammen mit phase 'rev').
//     Der Raum lehnt ans in jeder anderen Phase ab – und Koordinaten in der Frage (q).
//   - Tipps (guesses) sieht vor der Auflösung nur der Host. Alle anderen (auch der Fernseher) sehen nur, DASS jemand getippt hat
//     (guesses/<uid> = true), der eigene Tipp kommt vollständig zurück. Jede Verbindung bekommt dafür ihre eigene Sicht.
//   - Ein Tipp gilt nur für die laufende Runde (n), nur in Phase 'q', einmal je Runde und höchstens GRACE_MS nach q.until.
//   - Punkte rechnet der Host aus (gleiche Rechnung wie im Spiel: js/geo.js, js/draw.js) und schreibt res + players/<uid>/score.
//
// Baum unter dem Raum:
//   { host, created, act, lock?, cfg?: { … flach },
//     phase: 'lobby' | 'q' | 'rev' | 'end', n: Rundennummer,
//     q:   { k: 'pin'|'draw', t: Name, h?: Hinweis, id?, until?: Server-Zeit ms, … flach, ohne lon/lat },
//     ans: { lon?, lat?, id?, t?, h? }                    nur in Phase 'rev'/'end'
//     players: { <uid>: { name, on?, joined?, score?, look?, v? } }   v = Stand der App (Party.swift `PartyProto`), 2 = kann Pictionary   score schreibt nur der Host; look = Aussehen aus der App
//              (Text ≤ 60 aus Buchstaben, Ziffern, . _ -, z. B. „14.17.rings.DE.wave.1“ – der Raum liest ihn nicht, ergänzt 7.12.2026)
//     guesses: { <uid>: { n, lon, lat, at?, c? } | { n, d: [x, y, x, y, …], at? } }   d = Zeichnung (Bildschirmpunkte), c = aufgedeckte Detektiv-Hinweise (1–5)
//     res:     { <uid>: { pts, km?, pct? } } }             Ergebnis der Runde, schreibt der Host bei der Auflösung
//
// Geo-Pictionary (ergänzt 13.12.2026, pinorama SPIELDESIGN.md Punkt 8 – nur hinzugefügt, alte Fragen/Tipps gelten wie bisher):
//   q = { k: 'pict', t, by: <uid des Zeichners>, o1…o4: ISO3, until?, s? }   die vier Antworten sind öffentlich, die Lösung nicht
//   players/<by>/sk = { n, d: [x, y, …] }   Live-Skizze des Zeichners, für alle sichtbar; nur er, nur in Phase 'q' der Runde n,
//                                            bleibt zur Auflösung stehen, der Host löscht sie beim Rundenwechsel
//   guesses/<uid> = { n, o: 1–4, at? }       gewählte Antwort (Zeichner: welches Land er zeichnet) – verdeckt wie jeder Tipp
//
// Flaggen-Quiz und Länder-Größen (ergänzt 24.12.2026 – nur hinzugefügt, alle bisherigen Fragen/Tipps gelten unverändert):
//   q = { k: 'quiz', ty: 'flagquiz', t, m: 'flag'|'land', id: ISO3, o1…o4: ISO3, t0, until?, s? }
//   q = { k: 'quiz', ty: 'sizes', t, m: 'bigger'|'trap'|'stretch', id, o1, o2: ISO3, t0, until?, s? }
//   guesses/<uid> = { n, o: 1–4 (sizes: 1–2), at?, c?: 1 }   c = ohne Zeitdruck (VoiceOver)
//   guesses/<uid> = { n, f: 0,001–1000, at? }                 nur 'stretch': geschätzte ÷ echte Fläche
//
// Wer wer ist: wie bei Bingo – geheimer Schlüssel je Gerät, uid = Prüfsumme (hier mit eigenem Präfix 'geo-uid|').
// Wer den Raum anlegt, ist Host.
//
//   POST /geo/room   { key, code? } → { code }   (Content-Type text/plain genügt – dann fragt der Browser nicht vorab)
//   GET  /geo/ws/<code>              WebSocket
//
// Nachrichten an den Raum (JSON) – wie bei Bingo:
//   hello { key?, t0 }                       → hi { uid, host, now, t0 } + doc { v }   (ohne key nur lesen, z. B. Fernseher)
//   set { id, p, v } · upd { id, p, v: { "a/b": … } }   → ok { id } | no { id, e }   (v null = löschen, { ".sv": "timestamp" } = Server-Zeit)
//   … upd/set des Hosts dürfen rn (Runde) und rid (Auflöse-ID, [\w-] ≤ 40) tragen: Auflösen nur einmal je Runde, sonst ok { id, dup } (O6, ergänzt 8.12.2026)
//   kick { id, p: <uid> }   nur der Host: Spieler samt Tipp und Ergebnis weg, seine Verbindungen zu, kommt in diesen Raum nicht zurück → ok/no (ergänzt 25.12.2026)
//   od { id, p, v } (beim Trennen setzen) · odc { id, p } (abbrechen)   → ok/no
// Fehler (e): bad · denied · invalid · size · locked · many · gone · closed (keine Fragephase) · late (Zeit um) · done (schon getippt)
// Nachrichten vom Raum:
//   w { u: [[pfad, wert], …] }   geänderte Teile, schon gefiltert für den Empfänger ('' = ganzer Raum, null = gelöscht)
//   "pong" auf "ping" (automatisch) · err { e } kurz vor dem Schließen: full · slow · blocked · codes · kicked (danach wie „Raum weg“, das verstehen auch ältere Apps)
//   host { on }   ist der Host verbunden? – nach hello und wenn er kommt oder geht (ergänzt 6.12.2026, Audit G10)
//
// Bremsen gegen Missbrauch (geteiltes Gratis-Kontingent des Workers): dieselben wie bei Bingo, eigene Zähler (Präfix gox:).

const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const IDLE = 12 * 3600e3;        // Raum ohne Änderung → gelöscht
const MAXP = 60;                 // Mitspieler je Raum
const MAX_MSG = 32_000;          // Zeichen je Nachricht
const MAX_DOC = 400_000;         // Zeichen des ganzen Raums
const MAX_OD = 4;                // „beim Trennen“-Aufträge je Verbindung
const MAX_DRAW = 800;            // Zahlen je Zeichnung (= 400 Punkte)
const GRACE_MS = 2000;           // Tipps, die kurz nach Ablauf ankommen (Funkloch, Uhrabweichung), zählen noch
const RATE_N = 40, RATE_MS = 10_000;
const STRIKES = 3, STRIKE_MS = 10 * 60e3, BLOCK_MS = 2 * 60e3;
const MAX_CONN = 120;
const JOINS_PER_MIN = 40;
const MISS_PER_HOUR = 30;
const MAX_PATHS = 3 * MAXP + 20;  // neue Runde: guesses + res + Punkte aller Spieler in einem Schritt
export const CLOSE_SLOW = 4429, CLOSE_FULL = 4409;

/** Wortfilter für Namen (ergänzt 25.12.2026): sync.js setzt hier die Prüfung der Bestenliste ein. Gilt für Gäste, die beitreten oder sich umbenennen */
let nameOK = () => true;
export const useGeoNameFilter = f => { nameOK = f; };

export const newGeoCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => ALPH[b % ALPH.length]).join('');
/** uid aus dem geheimen Schlüssel des Geräts */
export async function geoUid(key) {
  if (typeof key !== 'string' || key.length < 16 || key.length > 80) return null;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('geo-uid|' + key)));
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 28);
}

// ---------- Prüfregeln ----------
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isStr = (v, max, min = 0) => typeof v === 'string' && v.length >= min && v.length <= max;
const only = (o, keys) => Object.keys(o).every(k => keys.includes(k));
const PHASES = ['lobby', 'q', 'rev', 'end'];
const isLon = v => isNum(v) && v >= -180 && v <= 180, isLat = v => isNum(v) && v >= -90 && v <= 90;

/** flaches Objekt: nur Texte (≤ 200), Zahlen, Ja/Nein */
const validFlat = (v, maxKeys = 20) => isObj(v) && Object.keys(v).length <= maxKeys
  && Object.values(v).every(x => isStr(x, 200) || isNum(x) || typeof x === 'boolean');
/** Frage: flach, ohne Koordinaten (die Antwort gehört nicht in die Frage) */
const isIso = v => typeof v === 'string' && /^[A-Z]{3}$/.test(v);
const QUIZ = { flagquiz: ['flag', 'land'], sizes: ['bigger', 'trap', 'stretch'] };
/** Flaggen-Quiz (vier Antworten) und Länder-Größen (zwei Länder), ergänzt 24.12.2026 */
function validQuiz(q) {
  if (!Object.hasOwn(QUIZ, q.ty) || !QUIZ[q.ty].includes(q.m)) return false;
  const o = q.ty === 'sizes' ? [q.o1, q.o2] : [q.o1, q.o2, q.o3, q.o4];
  return isStr(q.t, 80, 1) && isStr(q.id, 40, 1) && isNum(q.t0) && (q.until == null || isNum(q.until))
    && o.every(isIso) && new Set(o).size === o.length && (q.ty !== 'sizes' || (q.o3 == null && q.o4 == null));
}
function validQ(q) {
  if (!validFlat(q) || ['lon', 'lat', 'ans'].some(k => k in q)) return false;
  if (q.k === 'pict') {   // Geo-Pictionary: Zeichner + vier verschiedene Länder
    const o = [q.o1, q.o2, q.o3, q.o4];
    return isStr(q.t, 80, 1) && isStr(q.by, 40, 1) && /^[\w-]+$/.test(q.by) && o.every(isIso) && new Set(o).size === 4
      && (q.until == null || isNum(q.until)) && (q.id == null || isStr(q.id, 40));
  }
  if (q.k === 'quiz') return validQuiz(q);
  return (q.k === 'pin' || q.k === 'draw') && isStr(q.t, 80, 1) && (q.h == null || isStr(q.h, 120))
    && (q.id == null || isStr(q.id, 40)) && (q.until == null || isNum(q.until));
}
function validAns(a) {
  return isObj(a) && only(a, ['lon', 'lat', 'id', 't', 'h']) && (a.lon == null || isLon(a.lon)) && (a.lat == null || isLat(a.lat))
    && (a.lon == null) === (a.lat == null) && ['id', 't', 'h'].every(k => a[k] == null || isStr(a[k], 120));
}
const validDraw = d => Array.isArray(d) && d.length >= 2 && d.length <= MAX_DRAW && d.length % 2 === 0 && d.every(x => isNum(x) && Math.abs(x) <= 10_000);
function validPlayer(p) {
  if (!isObj(p) || !only(p, ['name', 'on', 'joined', 'score', 'look', 'sk', 'v'])) return false;
  if (p.v != null && !isInt(p.v, 1, 1000)) return false;   // Stand der App für Party-Spielarten (2 = kann Pictionary), ergänzt 13.12.2026
  if (p.sk != null && !(isObj(p.sk) && only(p.sk, ['n', 'd']) && isInt(p.sk.n, 0, 1000) && validDraw(p.sk.d))) return false;   // Pictionary-Skizze
  return isStr(p.name, 24, 1) && (p.on == null || typeof p.on === 'boolean')
    && (p.joined == null || isNum(p.joined)) && (p.score == null || isInt(p.score, 0, 10_000_000))
    && (p.look == null || (isStr(p.look, 60) && /^[\w.-]*$/.test(p.look)));   // Aussehen aus der App (Level, Farbe, Muster …), ergänzt 7.12.2026
}
function validGuess(g, n, q) {
  if (!isObj(g) || !only(g, ['n', 'lon', 'lat', 'd', 'at', 'c', 'o', 'f']) || g.n !== n) return false;
  if (g.at != null && !isNum(g.at)) return false;
  if (q?.k === 'quiz') {   // Flaggen-Quiz, Länder-Größen (24.12.2026)
    if (q.m === 'stretch') return only(g, ['n', 'f', 'at']) && isNum(g.f) && g.f >= 0.001 && g.f <= 1000;
    return only(g, ['n', 'o', 'at', 'c']) && isInt(g.o, 1, q.ty === 'sizes' ? 2 : 4) && (g.c == null || g.c === 1);
  }
  if (g.f != null) return false;
  if (g.o != null || q?.k === 'pict') return q?.k === 'pict' && isInt(g.o, 1, 4) && only(g, ['n', 'o', 'at']);   // Pictionary: nur Auswahl
  if (g.c != null && !isInt(g.c, 1, 5)) return false;   // Geo-Detektiv: so viele Hinweise hatte der Spieler aufgedeckt (6.12.2026)
  if (g.d != null) return g.lon == null && g.lat == null && Array.isArray(g.d) && g.d.length >= 6 && g.d.length <= MAX_DRAW
    && g.d.length % 2 === 0 && g.d.every(x => isNum(x) && Math.abs(x) <= 10_000);
  return isLon(g.lon) && isLat(g.lat);
}
const validRes = r => isObj(r) && only(r, ['pts', 'km', 'pct']) && isInt(r.pts, 0, 10_000)
  && (r.km == null || (isNum(r.km) && r.km >= 0 && r.km <= 21_000)) && (r.pct == null || (isNum(r.pct) && r.pct >= 0 && r.pct <= 100));
const idOk = id => /^[\w-]{1,40}$/.test(id);
function validMap(m, max, fn) {
  if (!isObj(m)) return false;
  const e = Object.entries(m);
  return e.length <= max && e.every(([id, v]) => idOk(id) && fn(v));
}
function validDoc(d, host) {
  if (d == null) return true;
  if (!isObj(d) || !only(d, ['host', 'created', 'act', 'lock', 'cfg', 'phase', 'n', 'q', 'ans', 'players', 'guesses', 'res'])) return false;
  if (d.host !== host) return false;
  if (d.lock != null && typeof d.lock !== 'boolean') return false;
  for (const k of ['created', 'act']) if (d[k] != null && !isNum(d[k])) return false;
  if (d.cfg != null && !validFlat(d.cfg)) return false;
  if (d.phase != null && !PHASES.includes(d.phase)) return false;
  if (d.n != null && !isInt(d.n, 0, 1000)) return false;
  if (d.q != null && !validQ(d.q)) return false;
  // Antwort erst bei der Auflösung – so landet sie nie vorher beim Server (und damit bei niemandem sonst)
  if (d.ans != null && (!(d.phase === 'rev' || d.phase === 'end') || !validAns(d.ans))) return false;
  if (d.players != null && !validMap(d.players, MAXP, validPlayer)) return false;
  // Pictionary-Skizze nur beim Zeichner der laufenden Runde (neue Runde → Host löscht sie im selben Schritt)
  if (d.players != null && Object.entries(d.players).some(([id, p]) => p.sk != null && !(d.q?.k === 'pict' && d.q.by === id && p.sk.n === (d.n ?? 0)))) return false;
  // Tipps gehören immer zur laufenden Runde: neue Runde → Host löscht guesses im selben Schritt
  if (d.guesses != null && !validMap(d.guesses, MAXP, g => validGuess(g, d.n ?? 0, d.q))) return false;
  if (d.res != null && !validMap(d.res, MAXP, validRes)) return false;
  return true;
}

// ---------- Baum ändern (wie bingo-room.js) ----------
const clone = v => v == null ? null : JSON.parse(JSON.stringify(v));
const BAD_KEY = new Set(['__proto__', 'constructor', 'prototype']);
const segsOf = p => { if (typeof p !== 'string') return null; const s = p.split('/').filter(Boolean); return s.some(x => BAD_KEY.has(x)) ? null : s; };
function clean(v, now) {
  if (v == null) return null;
  if (Array.isArray(v)) { const a = v.map(x => clean(x, now)); return a.some(x => x != null) ? a : null; }
  if (typeof v === 'object') {
    if (v['.sv'] === 'timestamp') return now;
    const o = {};
    for (const [k, x] of Object.entries(v)) { if (BAD_KEY.has(k)) continue; const c = clean(x, now); if (c != null) o[k] = c; }
    return Object.keys(o).length ? o : null;
  }
  return typeof v === 'number' && !Number.isFinite(v) ? null : v;
}
function setAt(root, segs, val) {
  if (!segs.length) return val;
  const top = isObj(root) || Array.isArray(root) ? root : {};
  let o = top;
  for (const s of segs.slice(0, -1)) { if (!(isObj(o[s]) || Array.isArray(o[s]))) o[s] = {}; o = o[s]; }
  const last = segs.at(-1);
  if (val == null) { if (Array.isArray(o)) o[last] = null; else delete o[last]; } else o[last] = val;
  return clean(top, 0);
}
const getAt = (root, segs) => segs.reduce((o, s) => o == null ? null : o[s] ?? null, root);
/** Welcher Teil an alle geht: bei Spielern, Tipps und Ergebnissen der ganze Eintrag, sonst der oberste Zweig */
const unitOf = segs => segs.slice(0, ['players', 'guesses', 'res'].includes(segs[0]) ? 2 : 1);

// ---------- Sicht je Empfänger ----------
/** Sieht dieser Empfänger alle Tipps? Host immer, alle anderen erst nach der Auflösung */
const seesAll = (d, uid) => !!d && (uid != null && uid === d.host || d.phase === 'rev' || d.phase === 'end');
const hideGuesses = (gs, uid) => gs == null ? null : Object.fromEntries(Object.entries(gs).map(([id, g]) => [id, id === uid ? g : true]));
/** Wert an Pfad segs (aus dem Stand d) so, wie ihn uid sehen darf */
function viewAt(d, segs, uid) {
  const v = getAt(d, segs);
  if (seesAll(d, uid) || v == null) return v;
  if (!segs.length) return { ...v, guesses: hideGuesses(v.guesses, uid) ?? undefined };
  if (segs[0] !== 'guesses') return v;
  if (segs.length === 1) return hideGuesses(v, uid);
  return segs[1] === uid ? v : true;
}

export class GeoRoom {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.doc = undefined;
    this.rate = new Map(); this.strikes = new Map(); this.blocked = new Map(); this.joinTimes = new Map(); this.missIps = new Set();
    try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); } catch {}
  }

  async load() {
    if (this.doc === undefined) {
      const raw = await this.ctx.storage.get('doc');
      this.doc = raw ? JSON.parse(raw) : null;
      this.touched = (await this.ctx.storage.get('touched')) || 0;
      this.ban = new Set((await this.ctx.storage.get('ban')) || []);   // Entfernte (uid), gilt so lange wie der Raum
    }
    return this.doc;
  }
  async save() {
    const now = Date.now();
    if (this.doc == null) { await this.ctx.storage.deleteAll(); this.touched = 0; this.ban = new Set(); return; }
    const first = !this.touched;
    this.touched = now;
    await this.ctx.storage.put({ doc: JSON.stringify(this.doc), touched: now });
    if (first || now - (this.alarmSet || 0) > 3600e3) { this.alarmSet = now; await this.ctx.storage.setAlarm(now + IDLE); }
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/init') {
      const { uid } = await request.json();
      const d = await this.load();
      if (d) return d.host === uid ? new Response('ok') : new Response('taken', { status: 409 });
      const now = Date.now();
      this.doc = { host: uid, created: now, act: now, phase: 'lobby', n: 0 };
      this.alarmSet = 0;
      await this.save();
      return new Response('ok');
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket', { status: 426 });
    const ip = request.headers.get('x-geo-ip') || '';
    const [client, server] = Object.values(new WebSocketPair());
    const refuse = (e, code) => { server.accept(); server.send(JSON.stringify({ t: 'err', e })); server.close(code, e); return new Response(null, { status: 101, webSocket: client }); };
    if (this.ctx.getWebSockets().length >= MAX_CONN) return refuse('full', CLOSE_FULL);
    if (!(await this.load()) && (await this.missed(ip)) > MISS_PER_HOUR) return refuse('codes', CLOSE_SLOW);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ uid: null, od: [], ip });
    return new Response(null, { status: 101, webSocket: client });
  }

  async missed(ip) {
    if (!ip || !this.env.DB) return 0;
    const h = new Date().toISOString().slice(0, 13), k = `gox:${ip.slice(0, 24)}:${h}`;
    try {
      if (this.missIps.has(k)) return (await this.env.DB.prepare('SELECT n FROM limits WHERE k = ?').bind(k).first())?.n || 0;
      this.missIps.add(k);
      return (await this.env.DB.prepare('INSERT INTO limits (k, n, day) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n').bind(k, h.slice(0, 10)).first())?.n || 0;
    } catch { return 0; }
  }
  flood(ws, key) {
    const now = Date.now(), r = this.rate.get(ws);
    if (!r || now - r[0] > RATE_MS) { this.rate.set(ws, [now, 1]); return false; }
    if (++r[1] <= RATE_N) return false;
    this.rate.delete(ws);
    const st = (this.strikes.get(key) || []).filter(t => now - t < STRIKE_MS).concat(now);
    this.strikes.set(key, st);
    if (st.length >= STRIKES) { this.blocked.set(key, now + BLOCK_MS); this.strikes.delete(key); }
    this.send(ws, { t: 'err', e: 'slow' });
    try { ws.close(CLOSE_SLOW, 'slow'); } catch {}
    return true;
  }

  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch {} }
  /** Änderungen verteilen – jede Verbindung bekommt ihre eigene Sicht (Tipps vor der Auflösung nur für den Host) */
  broadcast(units, d) {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        if (ws.readyState !== 1) continue;
        const att = ws.deserializeAttachment();
        if (!att?.hi) continue;
        ws.send(JSON.stringify({ t: 'w', u: units.map(s => [s.join('/'), d == null ? null : viewAt(d, s, att.uid)]) }));
      } catch {}
    }
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!isObj(m)) return;
    const att = ws.deserializeAttachment() || { uid: null, od: [] };
    const key = (att.ip || '') + '|' + (att.uid || '');
    if (m.t !== 'hello' && this.flood(ws, key)) return;
    const d = await this.load();
    if (m.t === 'hello') {
      att.uid = m.key ? await geoUid(m.key) : null; att.od = []; att.hi = true;
      if ((this.blocked.get((att.ip || '') + '|' + (att.uid || '')) || 0) > Date.now()) {
        this.send(ws, { t: 'err', e: 'blocked' }); try { ws.close(CLOSE_SLOW, 'blocked'); } catch {} return;
      }
      ws.serializeAttachment(att);
      this.send(ws, { t: 'hi', uid: att.uid, host: !!d && att.uid != null && d.host === att.uid, now: Date.now(), t0: isNum(m.t0) ? m.t0 : 0 });
      if (d && this.banned(att.uid)) return this.turnAway(ws);
      this.send(ws, { t: 'doc', v: d ? viewAt(d, [], att.uid) : null });
      if (!d) { try { ws.close(4404, 'gone'); } catch {} }
      else this.hostPresence(att.uid === d.host ? null : ws);   // G10 (6.12.2026): Host da? – an alle bzw. an den Neuen
      return;
    }
    const id = m.id, reply = e => this.send(ws, e ? { t: 'no', id, e } : { t: 'ok', id });
    if (!d) return reply('gone');
    if (this.banned(att.uid)) return reply('denied');
    if (m.t === 'kick') return reply(await this.kick(att.uid, m.p));
    if (m.t === 'set' || m.t === 'upd') {
      // O6 (ergänzt 8.12.2026): jede Runde nur einmal auflösen – Doppeltes/Verspätetes nicht anwenden, Stand zurückschicken
      if (att.uid && att.uid === d.host) await this.roundRec();
      const once = this.once(att.uid, m.t === 'set' ? [[m.p, m.v]] : this.expand(m.p, m.v), d, m);
      if (once) { this.send(ws, { t: 'w', u: [['', viewAt(this.doc, [], att.uid)]] }); return this.send(ws, { t: 'ok', id, dup: once }); }
      reply(await this.write(att.uid, m.t === 'set' ? [[m.p, m.v]] : this.expand(m.p, m.v), att.ip || ''));
      if (att.uid && att.uid === d.host) await this.noteRound(m);   // O6: Runde offen/aufgelöst merken
      if (this.doc === null) this.closeAll();
      return;
    }
    if (m.t === 'od') {
      const segs = segsOf(m.p);
      // „beim Trennen“ nur für den eigenen Spieler-Eintrag (z. B. on = false) – nicht für Tipps
      if (!segs || segs[0] !== 'players' || this.allowed(att.uid, segs, d, d) !== true) return reply('denied');
      att.od = att.od.filter(([p]) => p !== m.p).concat([[m.p, m.v ?? null]]).slice(-MAX_OD);
      ws.serializeAttachment(att);
      return reply();
    }
    if (m.t === 'odc') {
      const p = typeof m.p === 'string' ? m.p.replace(/\/+$/, '') : '';
      att.od = att.od.filter(([q]) => !(q === p || q.startsWith(p + '/')));
      ws.serializeAttachment(att);
      return reply();
    }
  }
  // ---------- Entfernen durch den Host (ergänzt 25.12.2026) ----------
  banned(uid) { return !!uid && !!this.ban?.has(uid); }
  /** Verbindung eines Entfernten beenden. „kicked“ kennen nur neue Apps, für ältere ist der Raum einfach weg (doc null) */
  turnAway(ws) {
    this.send(ws, { t: 'err', e: 'kicked' });
    this.send(ws, { t: 'doc', v: null });
    try { ws.serializeAttachment({ ...ws.deserializeAttachment(), od: [], hi: false }); ws.close(4404, 'kicked'); } catch {}
  }
  async kick(uid, who) {
    const d = this.doc;
    if (!uid || d.host !== uid) return 'denied';
    if (typeof who !== 'string' || !idOk(who) || BAD_KEY.has(who) || who === uid || !d.players?.[who]) return 'bad';
    const ban = new Set(this.ban).add(who);
    await this.ctx.storage.put('ban', [...ban]);
    this.ban = ban;
    const e = await this.write(uid, [[`players/${who}`, null], [`guesses/${who}`, null], [`res/${who}`, null]]);
    if (e) return e;
    for (const o of this.ctx.getWebSockets()) { try { if (o.deserializeAttachment()?.uid === who) this.turnAway(o); } catch {} }
    return null;
  }
  expand(p, v) {
    if (!isObj(v)) return null;
    const base = segsOf(p) || [];
    return Object.entries(v).map(([k, x]) => [[...base, ...(segsOf(k) || [])].join('/'), x]);
  }
  /** Darf uid hier schreiben? → true oder Fehlertext (vor = alter Stand, nach = neuer Stand) */
  allowed(uid, segs, vor, nach, now = Date.now()) {
    if (!uid || !vor) return 'denied';
    if (vor.host === uid) return true;   // Host darf alles in seinem Raum (Prüfung des Ergebnisses folgt)
    if (segs[1] !== uid) return 'denied';
    if (segs[0] === 'players') {
      // Punkte vergibt nur der Host – verlassen (ganzer Eintrag weg) darf man immer
      if (nach?.players?.[uid] == null) return true;
      const s0 = vor.players?.[uid]?.score ?? null, s1 = nach.players[uid].score ?? null;
      if (s0 !== s1) return 'denied';
      // Pictionary-Skizze ändern: nur in der Fragephase und in der Zeit (wer sie haben darf, prüft validDoc)
      if (JSON.stringify(vor.players?.[uid]?.sk ?? null) !== JSON.stringify(nach.players[uid].sk ?? null)) {
        if (vor.phase !== 'q' || !vor.q) return 'closed';
        if (isNum(vor.q.until) && now > vor.q.until + GRACE_MS) return 'late';
      }
      return true;
    }
    if (segs[0] === 'guesses') {
      if (!vor.players?.[uid]) return 'denied';                       // erst beitreten
      if (vor.phase !== 'q' || !vor.q) return 'closed';
      if (vor.guesses?.[uid]) return 'done';                         // ein Tipp je Runde, danach steht er
      if (isNum(vor.q.until) && now > vor.q.until + GRACE_MS) return 'late';
      const g = nach?.guesses?.[uid];
      return g == null || g.n === vor.n ? true : 'invalid';
    }
    return 'denied';
  }
  /** Ein oder mehrere Pfade auf einmal ändern – ganz oder gar nicht */
  async write(uid, list, ip = '') {
    if (!Array.isArray(list) || !list.length || list.length > MAX_PATHS) return 'bad';
    const vor = this.doc, now = Date.now();
    let nach = clone(vor);
    const units = new Map();
    for (const [p, v] of list) {
      const segs = segsOf(p);
      if (!segs || segs.length > 6 || segs.some(s => !/^[\w.-]{1,40}$/.test(s) || s.startsWith('.'))) return 'bad';
      nach = setAt(nach, segs, clean(v, now));
      const u = unitOf(segs); units.set(u.join('/'), u);
    }
    for (const [p] of list) { const a = this.allowed(uid, segsOf(p), vor, nach, now); if (a !== true) return a; }
    if (nach != null && (!isObj(nach) || !validDoc(nach, vor.host))) return 'invalid';
    if (nach != null && JSON.stringify(nach).length > MAX_DOC) return 'size';
    if (uid !== vor.host && nach?.players?.[uid] && nach.players[uid].name !== vor.players?.[uid]?.name && !nameOK(nach.players[uid].name)) return 'invalid';
    if (uid !== vor.host && !vor.players?.[uid] && nach?.players?.[uid]) {
      if (vor.lock) return 'locked';
      const t = (this.joinTimes.get(ip) || []).filter(x => now - x < 60e3);
      if (t.length >= JOINS_PER_MIN) return 'many';
      this.joinTimes.set(ip, t.concat(now));
    }
    this.doc = nach;
    await this.save();
    if (nach == null) { this.broadcast([[]], null); return null; }
    // Phase gewechselt (z. B. Auflösung): Tipps neu verteilen – jetzt für alle sichtbar bzw. wieder verdeckt
    if (vor.phase !== nach.phase && !units.has('')) units.set('guesses', ['guesses']);
    this.broadcast(units.has('') ? [[]] : [...units.values()], nach);
    return null;
  }

  async webSocketClose(ws) { this.rate.delete(ws); await this.dropped(ws); }
  async webSocketError(ws) { this.rate.delete(ws); await this.dropped(ws); }
  async dropped(ws) {
    const att = ws.deserializeAttachment();
    try { ws.close(1000); } catch {}
    if (att?.uid && att.hi && (await this.load())?.host === att.uid) this.hostPresence(null, ws);   // G10: Host weg → alle erfahren es
    if (!att?.uid || !att.od?.length) return;
    ws.serializeAttachment({ uid: att.uid, od: [] });
    if (this.ctx.getWebSockets().some(o => o !== ws && o.readyState === 1 && o.deserializeAttachment()?.uid === att.uid)) return;
    if (!(await this.load())) return;
    for (const [p, v] of att.od) await this.write(att.uid, [[p, v]]);
    if (this.doc === null) this.closeAll();
  }
  /** G10 (ergänzt 6.12.2026): { t: 'host', on } – ist der Host gerade verbunden? Nur an eine Verbindung (to) oder an alle.
   *  without = Verbindung, die gerade schließt. Ältere Apps kennen 't: host' nicht und überspringen die Nachricht. */
  hostPresence(to, without) {
    const host = this.doc?.host;
    if (!host) return;
    const all = this.ctx.getWebSockets().filter(o => o !== without);
    const on = all.some(o => { try { return o.readyState === 1 && o.deserializeAttachment()?.uid === host; } catch { return false; } });
    for (const o of to ? [to] : all) {
      try { if (o.readyState === 1 && o.deserializeAttachment()?.hi) o.send(JSON.stringify({ t: 'host', on })); } catch {}
    }
  }
  // ---------- O6 (ergänzt 8.12.2026): eine Runde wird nur einmal aufgelöst ----------
  // Der Host löst eine Runde mit einem upd { phase: 'rev', ans, res/…, players/…/score } auf; die Punkte bzw. der Duell-Schaden stehen
  // als fertige Summen darin. Käme dasselbe Auflösen zweimal an (Wiederholung nach Timeout, alte Verbindung, zweites Gerät mit dem
  // Host-Schlüssel), gäbe es alles doppelt. Neue Clients schicken dazu (außerhalb des Baums, ältere Worker übersehen es) rn = Runde und
  // rid = Auflöse-ID. Ohne rn gilt die Runde im Raum (ältere Builds). Abgefangen wird mit ok { dup } + dem ganzen Stand für den Absender:
  //   dup 'same'     – genau dieses Auflösen (gleiche rid) ist schon angewendet
  //   dup 'resolved' – die Runde ist schon aufgelöst (andere oder keine rid)
  //   dup 'stale'    – gehört zu einer anderen Runde (verspätet) bzw. eine Frage, die eine schon aufgelöste Runde wieder öffnen würde
  // Gemerkt wird je Raum { n, st: 'open' | 'done', rid?, at } unter 'round' (nicht im Baum, den sieht niemand).
  async roundRec() {
    if (this.round === undefined) this.round = (await this.ctx.storage.get('round')) || null;
    return this.round;
  }
  /** Phase und Runde, die diese Pfadliste schreiben würde (null = nicht gesetzt) */
  static writes(list) {
    let ph = null, n = null;
    for (const [p, v] of Array.isArray(list) ? list : []) {
      const s = segsOf(p);
      if (!s) continue;
      if (!s.length && isObj(v)) { if ('phase' in v) ph = v.phase; if ('n' in v) n = v.n; }
      else if (s.length === 1 && s[0] === 'phase') ph = v;
      else if (s.length === 1 && s[0] === 'n') n = v;
    }
    return { ph, n };
  }
  /** null = normal weiter; sonst Grund, warum diese Nachricht nicht angewendet wird */
  once(uid, list, d, m) {
    this.pend = null;
    if (!uid || !d || uid !== d.host) return null;
    const { ph, n } = GeoRoom.writes(list);
    const rid = typeof m.rid === 'string' && /^[\w-]{1,40}$/.test(m.rid) ? m.rid : null;
    if (ph === 'rev') {
      const rn = isInt(m.rn, 0, 1000) ? m.rn : isInt(n, 0, 1000) ? n : d.n;
      if (rn !== d.n) return 'stale';
      if (d.phase !== 'q') {
        if (d.phase !== 'rev') return 'stale';
        return rid && this.round?.n === d.n && this.round?.rid === rid ? 'same' : 'resolved';
      }
      this.pend = { n: d.n, st: 'done', rid };
      return null;
    }
    if (ph === 'q' && isInt(n, 0, 1000)) {
      // eine neue Frage darf keine schon aufgelöste (oder ältere) Runde wieder öffnen; Neustart geht über die Lobby (n = 0)
      if ((d.phase === 'rev' || d.phase === 'end') && n <= d.n) return 'stale';
      if (d.phase === 'q' && n < d.n) return 'stale';
      this.pend = { n, st: 'open' };
    }
    if (ph === 'lobby') this.pend = { n: 0, st: 'lobby' };
    return null;
  }
  /** nach dem Schreiben: hat es geklappt, die Runde merken */
  async noteRound(m) {
    const p = this.pend; this.pend = null;
    if (!p || !this.doc) return;
    const hit = p.st === 'done' ? this.doc.phase === 'rev' && this.doc.n === p.n
      : p.st === 'open' ? this.doc.phase === 'q' && this.doc.n === p.n : this.doc.phase === 'lobby';
    if (!hit) return;
    this.round = p.st === 'lobby' ? null : { n: p.n, st: p.st, ...(p.rid ? { rid: p.rid } : {}), at: Date.now() };
    try { if (this.round) await this.ctx.storage.put('round', this.round); else await this.ctx.storage.delete('round'); } catch {}
  }

  closeAll() { for (const ws of this.ctx.getWebSockets()) { try { ws.close(4404, 'gone'); } catch {} } }

  async alarm() {
    await this.load();
    if (!this.doc) return this.ctx.storage.deleteAll();
    const end = this.touched + IDLE;
    if (Date.now() < end) { this.alarmSet = Date.now(); return this.ctx.storage.setAlarm(end); }
    this.broadcast([[]], null);
    this.closeAll();
    this.doc = null; this.ban = new Set(); await this.ctx.storage.deleteAll();
  }
}
