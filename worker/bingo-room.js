// Bingo – Lobby-Raum: ein Durable Object je Lobby (WebSocket mit Hibernation-API). Ersetzt die Firebase Realtime Database.
//
// Der Raum hält dieselbe kleine Baumstruktur wie früher Firebase unter lobbies/<CODE>:
//   { host, created, act, bingo: { g, s, k, f?, z? }, match: {…}, round: {…},
//     players: { <uid>: { name, num, g, marks, on, bingo, joined, ok, guess, hr, bz, lm } } }
// und prüft jede Änderung wie die alten Regeln (Musik-Bingo-Lobby/mb/database.rules.json):
// nur der Spielleiter schreibt bingo/match/round/act und darf alles in der Lobby ändern (Spieler entfernen, „ok“ setzen);
// jeder Mitspieler schreibt nur seinen eigenen Eintrag (und „ok“ nicht auf true).
//
// Wer wer ist: Jedes Gerät hat einen geheimen Schlüssel (nur dort gespeichert). uid = Prüfsumme des Schlüssels –
// der Server rechnet sie selbst aus, man kann sich also nicht als jemand anderes ausgeben. Wer die Lobby anlegt, ist Spielleiter
// (seine uid steht in host) – ein Passwort braucht es nicht mehr.
//
//   POST /mb/room   { key, code? } → { code }   neue Lobby (4 Zeichen) – oder eine abgelaufene unter demselben Code neu anlegen
//   GET  /mb/ws/<code>              WebSocket
//
// Nachrichten an den Raum (JSON):
//   hello { key?, t }                       → hi { uid, now, t } + doc { v }   (ohne key nur lesen, z. B. Fernseher)
//   set { id, p, v } · upd { id, p, v: { "a/b": … } }   → ok { id } | no { id, e }   (v null = löschen, { ".sv": "timestamp" } = Server-Zeit)
//   od { id, p, v } (beim Trennen setzen) · odc { id, p } (abbrechen)   → ok/no
// Nachrichten vom Raum:
//   w { u: [[pfad, wert], …] }   geänderte Teile (Pfad relativ zur Lobby; '' = ganze Lobby, null = gelöscht)
//   "pong" auf "ping" (automatisch, ohne den Raum aufzuwecken)

const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const IDLE = 24 * 3600e3;        // Lobby ohne Änderung → gelöscht (wie früher die 24-h-Regel)
const MAXP = 150;                // Mitspieler je Lobby
const MAX_MSG = 32_000;          // Zeichen je Nachricht
const MAX_DOC = 400_000;         // Zeichen der ganzen Lobby
const MAX_OD = 6;                // „beim Trennen“-Aufträge je Verbindung

export const newBingoCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => ALPH[b % ALPH.length]).join('');
/** uid aus dem geheimen Schlüssel des Geräts (gleiche Rechnung in lobby.js und MBFirebase.swift) */
export async function bingoUid(key) {
  if (typeof key !== 'string' || key.length < 16 || key.length > 80) return null;
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mb-uid|' + key)));
  return [...h].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 28);
}

// ---------- Prüfregeln (wie database.rules.json) ----------
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isStr = (v, max, min = 0) => typeof v === 'string' && v.length >= min && v.length <= max;
const entries = v => Array.isArray(v) ? v.map((x, i) => [String(i), x]) : isObj(v) ? Object.entries(v) : null;
const only = (o, keys) => Object.keys(o).every(k => keys.includes(k));
const pair = (v, a, b) => isObj(v) && only(v, [a, b]) && isNum(v[a]) && isNum(v[b]);

function validCat(c) {
  return isObj(c) && only(c, ['i', 'c', 'e', 'n']) && isStr(c.i, 40)
    && (c.c == null || isStr(c.c, 12)) && (c.e == null || isStr(c.e, 16)) && (c.n == null || isStr(c.n, 40));
}
function validBingo(b) {
  if (!isObj(b) || !only(b, ['g', 's', 'k', 'f', 'z'])) return false;
  if (!isStr(b.g, 20) || !isNum(b.s) || b.s < 3 || b.s > 5) return false;
  for (const k of ['f', 'z']) if (b[k] != null && !isNum(b[k]) && typeof b[k] !== 'boolean') return false;
  const ks = entries(b.k);
  return !!ks && ks.length <= 30 && ks.every(([, c]) => validCat(c));
}
/** round/match: frei aufgebaut, nur Texte begrenzt (wie "$f": "!newData.isString() || length <= 500") */
function validLoose(v) { const e = entries(v); return !!e && e.every(([, x]) => typeof x !== 'string' || x.length <= 500); }
function validPlayer(p) {
  if (!isObj(p) || !only(p, ['name', 'num', 'g', 'marks', 'on', 'bingo', 'joined', 'ok', 'guess', 'hr', 'bz', 'lm'])) return false;
  if (!isStr(p.name, 24, 1) || !isNum(p.num) || p.num < 1000 || p.num > 9999) return false;
  if (p.g != null && !isStr(p.g, 20)) return false;
  if (p.marks != null) { const m = entries(p.marks); if (!m || m.length > 25 || !m.every(([, x]) => isNum(x) && x >= 0 && x <= 24)) return false; }
  for (const k of ['on', 'ok']) if (p[k] != null && typeof p[k] !== 'boolean') return false;
  for (const k of ['bingo', 'joined']) if (p[k] != null && !isNum(p[k])) return false;
  if (p.guess != null && !(isObj(p.guess) && only(p.guess, ['t', 'n']) && isStr(p.guess.t, 80) && isNum(p.guess.n))) return false;
  for (const k of ['hr', 'bz']) if (p[k] != null && !pair(p[k], 'n', 't')) return false;
  if (p.lm != null && !pair(p.lm, 'n', 'i')) return false;
  return true;
}
function validDoc(d, host) {
  if (d == null) return true;
  if (!isObj(d) || !only(d, ['host', 'created', 'act', 'bingo', 'match', 'round', 'players'])) return false;
  if (d.host !== host) return false;
  for (const k of ['created', 'act']) if (d[k] != null && !isNum(d[k])) return false;
  if (d.bingo != null && !validBingo(d.bingo)) return false;
  for (const k of ['round', 'match']) if (d[k] != null && !validLoose(d[k])) return false;
  if (d.players != null) {
    if (!isObj(d.players)) return false;
    const ps = Object.entries(d.players);
    if (ps.length > MAXP || !ps.every(([id, p]) => /^[\w-]{1,40}$/.test(id) && validPlayer(p))) return false;
  }
  return true;
}

// ---------- Baum ändern wie Firebase ----------
const clone = v => v == null ? null : JSON.parse(JSON.stringify(v));
const segsOf = p => typeof p === 'string' ? p.split('/').filter(Boolean) : null;
/** Server-Zeit einsetzen, null-Werte und leere Objekte/Listen entfernen (wie Firebase) */
function clean(v, now) {
  if (v == null) return null;
  if (Array.isArray(v)) { const a = v.map(x => clean(x, now)); return a.some(x => x != null) ? a : null; }
  if (typeof v === 'object') {
    if (v['.sv'] === 'timestamp') return now;
    const o = {};
    for (const [k, x] of Object.entries(v)) { const c = clean(x, now); if (c != null) o[k] = c; }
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
  return clean(top, 0);   // leere Zweige entfernen (Zeitstempel sind schon eingesetzt)
}
const getAt = (root, segs) => segs.reduce((o, s) => o == null ? null : o[s] ?? null, root);
/** Welcher Teil an alle geht: bei Spielern der ganze Eintrag, sonst der oberste Zweig */
const unitOf = segs => segs.slice(0, segs[0] === 'players' ? 2 : 1);

export class BingoRoom {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.doc = undefined;
    // Lebenszeichen der Handys beantworten, ohne den Raum aufzuwecken (zählt nicht als Anfrage an den Raum)
    try { ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); } catch {}
  }

  async load() {
    if (this.doc === undefined) {
      const raw = await this.ctx.storage.get('doc');
      this.doc = raw ? JSON.parse(raw) : null;
      this.touched = (await this.ctx.storage.get('touched')) || 0;
    }
    return this.doc;
  }
  async save() {
    const now = Date.now();
    if (this.doc == null) { await this.ctx.storage.deleteAll(); this.touched = 0; return; }
    const first = !this.touched;
    this.touched = now;
    await this.ctx.storage.put({ doc: JSON.stringify(this.doc), touched: now });
    // Wecker nur selten neu stellen (jedes Stellen ist ein Schreibvorgang); alarm() verschiebt ihn bei Bedarf
    if (first || now - (this.alarmSet || 0) > 3600e3) { this.alarmSet = now; await this.ctx.storage.setAlarm(now + IDLE); }
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/init') {
      const { uid } = await request.json();
      const d = await this.load();
      if (d) return d.host === uid ? new Response('ok') : new Response('taken', { status: 409 });
      const now = Date.now();
      this.doc = { host: uid, created: now, act: now };
      this.alarmSet = 0;
      await this.save();
      return new Response('ok');
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket', { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ uid: null, od: [] });
    return new Response(null, { status: 101, webSocket: client });
  }

  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch {} }
  broadcast(o) { const s = JSON.stringify(o); for (const ws of this.ctx.getWebSockets()) { try { if (ws.readyState === 1) ws.send(s); } catch {} } }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!isObj(m)) return;
    const d = await this.load();
    const att = ws.deserializeAttachment() || { uid: null, od: [] };
    if (m.t === 'hello') {
      att.uid = m.key ? await bingoUid(m.key) : null; att.od = [];
      ws.serializeAttachment(att);
      this.send(ws, { t: 'hi', uid: att.uid, now: Date.now(), t0: isNum(m.t0) ? m.t0 : 0 });
      this.send(ws, { t: 'doc', v: d });
      if (!d) { try { ws.close(4404, 'gone'); } catch {} }   // Lobby gibt es nicht (mehr)
      return;
    }
    const id = m.id, reply = e => this.send(ws, e ? { t: 'no', id, e } : { t: 'ok', id });
    if (!d) return reply('gone');
    if (m.t === 'set' || m.t === 'upd') {
      reply(await this.write(att.uid, m.t === 'set' ? [[m.p, m.v]] : this.expand(m.p, m.v)));
      if (this.doc === null) this.closeAll();   // Lobby gelöscht: erst bestätigen, dann alle trennen
      return;
    }
    if (m.t === 'od') {
      const segs = segsOf(m.p);
      if (!segs || !this.allowed(att.uid, segs, d, d)) return reply('denied');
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
  /** upd { p, v: { "a/b": x } } → einzelne Pfade */
  expand(p, v) {
    if (!isObj(v)) return null;
    const base = segsOf(p) || [];
    return Object.entries(v).map(([k, x]) => [[...base, ...(segsOf(k) || [])].join('/'), x]);
  }
  /** Darf uid an dieser Stelle schreiben? (vor = alter Stand, nach = neuer Stand) */
  allowed(uid, segs, vor, nach) {
    if (!uid || !vor) return false;
    if (vor.host === uid) return true;   // Spielleiter darf alles in seiner Lobby (Prüfung des Ergebnisses folgt)
    if (segs[0] !== 'players' || segs[1] !== uid || !vor.bingo) return false;
    // „ok“ (Bingo bestätigt) setzt nur der Spielleiter – löschen darf man es selbst
    const ok0 = vor.players?.[uid]?.ok ?? null, ok1 = nach?.players?.[uid]?.ok ?? null;
    return ok1 == null || ok1 === ok0;
  }
  /** Ein oder mehrere Pfade auf einmal ändern – ganz oder gar nicht */
  async write(uid, list) {
    if (!Array.isArray(list) || !list.length || list.length > 60) return 'bad';
    const vor = this.doc, now = Date.now();
    let nach = clone(vor);
    const units = new Map();
    for (const [p, v] of list) {
      const segs = segsOf(p);
      if (!segs || segs.length > 6 || segs.some(s => !/^[\w.-]{1,40}$/.test(s) || s.startsWith('.'))) return 'bad';
      nach = setAt(nach, segs, clean(v, now));
      const u = unitOf(segs); units.set(u.join('/'), u);
    }
    for (const [p] of list) if (!this.allowed(uid, segsOf(p), vor, nach)) return 'denied';
    if (nach != null && (!isObj(nach) || !validDoc(nach, vor.host))) return 'invalid';
    if (nach != null && JSON.stringify(nach).length > MAX_DOC) return 'size';
    this.doc = nach;
    await this.save();
    if (nach == null) {   // Lobby gelöscht (Spielleiter hat beendet)
      this.broadcast({ t: 'w', u: [['', null]] });
      return null;
    }
    const all = units.has('');
    this.broadcast({ t: 'w', u: all ? [['', nach]] : [...units.values()].map(s => [s.join('/'), getAt(nach, s)]) });
    return null;
  }

  async webSocketClose(ws) { await this.dropped(ws); }
  async webSocketError(ws) { await this.dropped(ws); }
  /** Verbindung weg: „beim Trennen“-Aufträge ausführen (z. B. players/<uid>/on = false) */
  async dropped(ws) {
    const att = ws.deserializeAttachment();
    try { ws.close(1000); } catch {}
    if (!att?.uid || !att.od?.length) return;
    ws.serializeAttachment({ uid: att.uid, od: [] });
    if (!(await this.load())) return;
    for (const [p, v] of att.od) await this.write(att.uid, [[p, v]]);
    if (this.doc === null) this.closeAll();
  }
  closeAll() { for (const ws of this.ctx.getWebSockets()) { try { ws.close(4404, 'gone'); } catch {} } }

  async alarm() {
    await this.load();
    if (!this.doc) return this.ctx.storage.deleteAll();
    const end = this.touched + IDLE;
    if (Date.now() < end) { this.alarmSet = Date.now(); return this.ctx.storage.setAlarm(end); }
    this.broadcast({ t: 'w', u: [['', null]] });
    this.closeAll();
    this.doc = null; await this.ctx.storage.deleteAll();
  }
}
