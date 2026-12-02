// Encore – Raum für „Mit Freunden“: ein Durable Object je Raum (WebSocket mit Hibernation-API).
//
// Der Raum rechnet: Er hält Stapel und Hände (Spiel-Logik aus Encore/js/engine.js, beim Hochladen eingebunden),
// prüft jeden Zug und führt die Computer-Gegner. Jedes Handy bekommt nur die eigene Hand, von den anderen nur die Anzahl.
// Gespeichert wird nichts über die Spieler außer Name und Emoji für die Dauer des Raums; unbenutzte Räume sind nach 6 Stunden weg.
//
//   POST /enc/room        → { code }   neuer Raum (5 Zeichen), höchstens ROOMS_PER_DAY pro Anschluss und Tag
//   GET  /enc/ws/<code>   WebSocket
//
// Nachrichten an den Raum (JSON):
//   hello { token?, name, emoji }     beitreten bzw. mit token (aus „welcome“) wieder einsteigen
//   opt { level, rules } · bot · remove { pid } · start        nur Gastgeber, in der Lobby
//   play { id, reason, wish } · draw · pass · encore · catch { pid }   am Tisch
//   next (Gastgeber: nächste Runde) · lobby (Gastgeber: zurück in die Lobby) · leave
// Nachrichten vom Raum:
//   welcome { token, me, code } · state { phase, code, me, host, seats, opt, match, view } (Lobby, Rundenstart, Wiedereinstieg)
//   ev { ev, view, match } (ein Zug – zum Animieren) · upd { view, seats, host } (ohne Animation) · err { e }
import Encore from '../../Encore/js/engine.js';

const MAXP = 6;
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOTS = [['DJ Vinyl', '🎧'], ['Kassettenkind', '📼'], ['Bassline', '🎸'], ['Synthie', '🎹'], ['Drumroll', '🥁']];
const SPARE = ['🎷', '🎺', '🪕', '🎻', '📻'];
const DECS = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
// alle Gründe aus Encore.reasons (fehlte einer, würde ein richtiger Zug mit diesem Grund als falsch gewertet – z. B. „Gleiches Land“)
const REASONS = new Set(['dec', 'genre', 'artist', 'land', 'word', 'act', 'wild', 'any', 'auto']);
const LEVELS = new Set(['easy', 'normal', 'hard']);
const SILENT_MS = 75_000;        // verbunden, aber so lange kein Lebenszeichen (gesperrtes Handy, Tab im Hintergrund) → gilt als weg
const AWAY_MS = 30_000;          // so lange wird auf jemanden ohne Verbindung gewartet, dann zieht ein Computer-Gegner für ihn
const GRACE = 2500;              // so lange hat man nach dem Ablegen der vorletzten Karte Zeit für „Zugabe!“
const IDLE = 6 * 3600e3;         // Raum ohne Bewegung → gelöscht
const FORGET = { easy: .25, normal: .15, hard: .05 };
// Spiel heißt jetzt „Back to Back“ (Ordner/Code: Encore) – bis die neue Adresse live ist, auch die alte versuchen
const CARDS_URLS = ['https://jukeboxquiz.de/back-to-back/data/cards.json', 'https://jukeboxquiz.de/encore/data/cards.json'];

export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => ALPH[b % ALPH.length]).join('');
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
const cleanEmoji = s => { const e = String(s || '').trim(); return e && e.length <= 12 && !/[\w<>]/.test(e) ? e : '🙂'; };
const goal = n => 50 + 50 * (n - 1);   // wie im Solo-Spiel: mehr Mitspieler = höheres Ziel

let CARDS = null;   // Karten je Worker-Instanz einmal laden

export class EncoreRoom {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.room = undefined; }

  async load() {
    if (this.room === undefined) {
      const raw = await this.ctx.storage.get('room');
      this.room = raw ? JSON.parse(raw) : null;
      if (this.room?.G) Encore.revive(this.room.G);
    }
    return this.room;
  }
  async save() { if (this.room) await this.ctx.storage.put('room', JSON.stringify(this.room)); }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/init') {
      if (await this.load()) return new Response('taken', { status: 409 });
      const { code } = await request.json();
      this.room = { code, created: Date.now(), touched: Date.now(), phase: 'lobby', seats: [], host: 0, opt: { level: 'easy', rules: {} }, match: null, G: null, timers: [], nextMove: 0 };
      await this.commit();
      return new Response('ok');
    }
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('websocket', { status: 426 });
    if (!(await this.load())) return new Response('unknown room', { status: 404 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---------- Verbindungen ----------
  sockets(pid) { return this.ctx.getWebSockets().filter(ws => { const a = ws.deserializeAttachment(); return a && (pid == null || a.pid === pid) && ws.readyState === 1; }); }
  send(ws, o) { try { ws.send(JSON.stringify(o)); } catch {} }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 2000) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const R = await this.load();
    if (!R) { this.send(ws, { t: 'err', e: 'gone' }); try { ws.close(1000, 'gone'); } catch {} return; }
    { const a = ws.deserializeAttachment(); if (a) ws.serializeAttachment({ ...a, seen: Date.now() }); }   // Lebenszeichen (auch ping)
    if (m.t === 'ping') return this.send(ws, { t: 'pong' });
    if (m.t === 'hello') { try { this.hello(ws, m); } catch (e) { console.error('encore hello', e); this.room = undefined; return; } return this.commit(); }
    const att = ws.deserializeAttachment(), seat = att && R.seats[att.pid];
    if (!seat || seat.token !== att.token) { this.send(ws, { t: 'err', e: 'kicked' }); try { ws.close(1000, 'kicked'); } catch {} return; }
    const n0 = this.emits = this.emits || 0;
    try {
      await this.handle(att.pid, m, ws);
      // Zug nicht angenommen (nicht dran, schon gezogen …): trotzdem antworten, sonst wartet das Handy ewig
      if (['play', 'draw', 'pass'].includes(m.t) && this.emits === n0 && this.room.G) this.send(ws, { t: 'upd', view: this.viewFor(att.pid), seats: this.publicSeats(), host: this.room.host, match: this.room.match });
    }
    catch (e) { console.error('encore', m.t, e); this.room = undefined; return; }   // halb geänderten Stand verwerfen (beim nächsten Mal frisch aus dem Speicher)
    await this.commit();
  }
  async webSocketClose(ws) { await this.dropped(ws); }
  async webSocketError(ws) { await this.dropped(ws); }
  async dropped(ws) {
    const R = await this.load(), att = ws.deserializeAttachment();
    try { ws.close(1000); } catch {}
    if (!R || !att || !R.seats[att.pid] || R.seats[att.pid].token !== att.token) return;
    if (this.sockets(att.pid).some(x => x !== ws)) return;   // noch in einem anderen Tab offen
    const s = R.seats[att.pid]; s.on = false; s.off = Date.now();
    this.presence();
    await this.commit(false);
  }

  hello(ws, m) {
    const R = this.room, name = cleanName(m.name), emoji = cleanEmoji(m.emoji);
    let pid = typeof m.token === 'string' ? R.seats.findIndex(s => !s.bot && s.token === m.token) : -1;
    if (pid >= 0) {
      const s = R.seats[pid]; s.on = true; s.off = 0; s.left = false;
      if (R.phase === 'lobby' && name) { s.name = name; s.emoji = emoji; }
    } else {
      if (R.phase !== 'lobby') return this.refuse(ws, 'started');
      if (R.seats.length >= MAXP) return this.refuse(ws, 'full');
      if (!name) return this.refuse(ws, 'name');
      pid = R.seats.length;
      R.seats.push({ token: token(), name, emoji, bot: false, on: true, off: 0, left: false });
      if (!R.seats.some((s, i) => i !== pid && !s.bot)) R.host = pid;
    }
    const s = R.seats[pid];
    ws.serializeAttachment({ pid, token: s.token, seen: Date.now() });
    this.send(ws, { t: 'welcome', token: s.token, me: pid, code: R.code });
    this.hostCheck();
    if (R.phase === 'lobby') this.broadcastState();
    else { this.send(ws, this.stateFor(pid)); this.presence(); }
  }
  refuse(ws, e) { this.send(ws, { t: 'err', e }); try { ws.close(1000, e); } catch {} }

  /** Gastgeber weg (ausgetreten oder lange ohne Verbindung)? → der nächste anwesende Mensch übernimmt */
  hostCheck() {
    const R = this.room, h = R.seats[R.host], now = Date.now();
    if (h && !h.bot && !h.left && (h.on || now - h.off < AWAY_MS)) return;
    const n = R.seats.findIndex(s => !s.bot && !s.left && s.on);
    if (n >= 0) R.host = n;
  }

  // ---------- Züge und Lobby ----------
  handle(pid, m, ws) {
    this.hostCheck();   // Gastgeber lange weg? → zuerst übergeben, dann zählt der neue
    const R = this.room, isHost = pid === R.host;
    if (m.t === 'leave') return this.leave(pid);
    if (R.phase === 'lobby') {
      if (!isHost) return;
      if (m.t === 'opt') {
        if (LEVELS.has(m.level)) R.opt.level = m.level;
        if (m.rules && typeof m.rules === 'object') R.opt.rules = Object.fromEntries(Object.keys(Encore.RULES).map(k => [k, !!(m.rules[k] ?? Encore.RULES[k])]));
      } else if (m.t === 'bot') {
        if (R.seats.length >= MAXP) return;
        const used = new Set(R.seats.map(s => s.emoji)), names = new Set(R.seats.map(s => s.name));
        const [name, emoji] = BOTS.find(([n]) => !names.has(n)) || ['Bot ' + R.seats.length, '🤖'];
        R.seats.push({ token: token(), name, emoji: used.has(emoji) ? SPARE.find(e => !used.has(e)) || '🤖' : emoji, bot: true, on: true, off: 0, left: false });
      } else if (m.t === 'remove') {
        const i = m.pid | 0; if (i === pid || !R.seats[i]) return;
        this.removeSeat(i);
      } else if (m.t === 'start') {
        if (R.seats.length < 2) return this.send(ws, { t: 'err', e: 'few' });
        return this.once(() => this.startMatch());
      } else return;
      return this.broadcastState();
    }
    const G = R.G; if (!G) return;
    if (G.winner != null) {
      if (!isHost) return;
      if (m.t === 'next') return this.once(() => { if (R.match.over) { R.match = { round: 0, totals: R.seats.map(() => 0) }; } return this.newRound(); });
      if (m.t === 'lobby') {
        R.phase = 'lobby'; R.G = null; R.match = null;
        for (let i = R.seats.length - 1; i >= 0; i--) if (R.seats[i].left) this.removeSeat(i);   // Ausgetretene verlassen auch die Lobby
        return this.broadcastState();
      }
      return;
    }
    if (m.t === 'catch') return this.catchMove(pid, m.pid | 0);
    if (m.t === 'encore') {
      const p = G.players[pid];
      if (p.hand.length === 1 && !p.called) { Encore.callEncore(G, pid); this.emit({ k: 'encore', pid }); }
      else if (p.hand.length === 2 && G.turn === pid) p.pre = true;
      return;
    }
    if (G.turn !== pid) return;
    if (m.t === 'play') {
      const r = this.playMove(pid, +m.id, 'auto', DECS.includes(+m.wish) ? +m.wish : undefined);   // es zählt jeder Grund, der stimmt (der Server prüft)
      if (r.invalid) this.send(ws, { t: 'err', e: 'nope', id: +m.id });
    } else if (m.t === 'draw') this.drawMove(pid);
    else if (m.t === 'pass') { if (G.drewThisTurn || G.extra) { G.players[pid].pre = false; Encore.pass(G, pid); this.emit({ k: 'pass', pid }); } }
  }

  /** Start/nächste Runde nur einmal: beim Laden der Karten (fetch) kämen sonst doppelte Taps durch → Runde +2 */
  async once(fn) {
    if (this.starting) return;
    this.starting = true;
    try { return await fn(); } finally { this.starting = false; }
  }

  removeSeat(i) {
    const R = this.room, gone = R.seats[i];
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment(); if (!a) continue;
      if (a.pid === i) { this.send(ws, { t: 'err', e: 'kicked' }); ws.serializeAttachment(null); try { ws.close(1000, 'kicked'); } catch {} }
      else if (a.pid > i) ws.serializeAttachment({ ...a, pid: a.pid - 1 });
    }
    R.seats.splice(i, 1);
    if (R.host > i) R.host--;
    else if (R.host === i) this.fixHost();
    return gone;
  }
  fixHost() { const R = this.room; if (!R.seats[R.host] || R.seats[R.host].bot) R.host = Math.max(0, R.seats.findIndex(s => !s.bot)); }

  leave(pid) {
    const R = this.room;
    if (R.phase === 'lobby') { this.removeSeat(pid); this.hostCheck(); return this.broadcastState(); }
    // am Tisch: ein Computer-Gegner spielt für ihn weiter
    const s = R.seats[pid]; s.left = true; s.on = false; s.off = Date.now();
    for (const ws of this.sockets(pid)) { ws.serializeAttachment(null); try { ws.close(1000, 'left'); } catch {} }
    this.hostCheck(); this.presence();
  }

  /** Karten (Encore/data/cards.json) – je Worker-Instanz einmal geladen; nach Neustart/Ruhezustand wieder */
  async cards() {
    if (!CARDS) {
      for (const url of this.env.ENC_CARDS ? [this.env.ENC_CARDS] : CARDS_URLS) {
        try {
          const r = await fetch(url, { cf: { cacheTtl: 3600 } });
          if (!r.ok) continue;
          const c = (await r.json()).cards;
          if (Array.isArray(c) && c.length > 100) { CARDS = c; break; }
        } catch {}
      }
    }
    if (!CARDS) this.broadcast(() => ({ t: 'err', e: 'cards' }));
    return CARDS;
  }
  async startMatch() {
    const R = this.room;
    if (!(await this.cards())) return;
    R.match = { round: 0, totals: R.seats.map(() => 0) };
    await this.newRound();
  }
  async newRound() {
    if (!(await this.cards())) return;
    const R = this.room, lvl = R.opt.level;
    R.match.round++; R.match.over = false;
    const players = R.seats.map(s => ({ name: s.name, emoji: s.emoji, bot: s.bot ? lvl : null }));
    const G = Encore.newGame({ cards: CARDS, players, level: lvl, rules: R.opt.rules, seed: crypto.getRandomValues(new Uint32Array(1))[0] });
    G.turn = (R.match.round - 1) % players.length;
    R.G = G; R.phase = 'play';
    R.nextMove = Date.now() + 2200;   // erst den Tisch aufbauen lassen
    this.broadcastState();
  }

  playMove(pid, id, reason, wish) {
    const G = this.room.G, p = G.players[pid], bot = this.botControlled(pid);
    const r = Encore.play(G, pid, id, reason, wish);
    if (r.invalid) return r;
    const pre = p.pre; p.pre = false;
    // „Zugabe!“: wer sie vorher gedrückt hat, hat gerufen – Computer-Gegner vergessen es manchmal.
    // Schon VOR dem Zug-Ereignis festhalten, damit kein Handy kurz einen „Zugabe!“-Knopf zeigt.
    let called = false;
    if (r.ok && !r.won && p.hand.length === 1) {
      if (pre) { Encore.callEncore(G, pid); called = true; }
      else if (bot) {
        if (G.R() < (FORGET[p.bot] || FORGET.normal)) p.forgot = true;
        else { Encore.callEncore(G, pid); called = true; }
      }
    }
    this.emit({ k: 'play', pid, card: r.card, ok: r.ok, effects: r.effects || [], penalty: r.penalty || [], won: !!r.won });
    if (called) this.emit({ k: 'encore', pid });
    if (G.winner != null) this.roundEnd();
    return r;
  }
  drawMove(pid) {
    const G = this.room.G, pend = G.pendingDraw, skip = G.pendingSkip, extra = G.extra;
    if (!pend && !skip && !extra && G.drewThisTurn) return;
    G.players[pid].pre = false;   // vorab gerufene „Zugabe!“ gilt nur für den Zug, in dem man ablegt
    const d = Encore.draw(G, pid);
    this.emit({ k: 'draw', pid, cards: d, pend, skip, extra });
    if (G.winner != null) this.roundEnd();
  }
  catchMove(by, victim) {
    const G = this.room.G, p = G.players[victim];
    if (!p || victim === by || !this.catchable(p)) return;
    p.forgot = false;
    const d = Encore.catchPlayer(G, victim);
    if (d.length) this.emit({ k: 'catch', by, victim, cards: d });
    if (G.winner != null) this.roundEnd();
  }
  roundEnd() {
    const R = this.room, G = R.G, w = G.winner, pts = G.roundPoints || 0;
    R.match.totals[w] += pts;
    R.match.over = R.match.totals[w] >= goal(G.players.length);
    this.emit({ k: 'round', winner: w, pts, totals: R.match.totals, over: R.match.over, dry: !!G.dry });
  }

  /** Computer-Gegner (oder Vertretung für jemanden ohne Verbindung) ist dran */
  botTurn() {
    const G = this.room.G, pid = G.turn, p = G.players[pid];
    if (p.forgot) { p.forgot = false; if (p.hand.length === 1) { Encore.callEncore(G, pid); this.emit({ k: 'encore', pid }); } }
    const m = Encore.botMove(G);
    if (m.type === 'play') { const r = this.playMove(pid, m.cardId, m.reason, m.wish); if (r.invalid) this.drawMove(pid); }
    else if (m.type === 'draw') this.drawMove(pid);
    else { Encore.pass(G, pid); this.emit({ k: 'pass', pid }); }
  }
  /** Ein Computer-Gegner erwischt einen Menschen, der „Zugabe!“ vergessen hat */
  botCatch(victim) {
    const G = this.room.G, by = G.players.findIndex(p => p.id !== victim && this.botControlled(p.id));
    if (by >= 0) this.catchMove(by, victim);
  }

  botControlled(pid) {
    const s = this.room.seats[pid]; if (!s) return false;
    if (s.bot || s.left) return true;
    if (!s.on) return Date.now() - s.off >= AWAY_MS;
    const seen = this.seenOf(pid);   // verbunden, aber lange still (Verbindung hängt) → wie weg
    return !!seen && Date.now() - seen >= SILENT_MS;
  }
  /** letztes Lebenszeichen eines Spielers (über alle seine Verbindungen) – 0 = unbekannt */
  seenOf(pid) { return Math.max(0, ...this.sockets(pid).map(ws => ws.deserializeAttachment()?.seen || 0)); }
  catchable(p) {
    if (p.hand.length !== 1 || p.called) return false;
    return this.botControlled(p.id) ? !!p.forgot : !!p.oneAt && Date.now() - p.oneAt >= GRACE;
  }

  // ---------- Senden ----------
  publicSeats() { return this.room.seats.map(s => ({ name: s.name, emoji: s.emoji, bot: s.bot, on: s.bot || s.on, left: s.left })); }
  viewFor(pid) {
    const R = this.room, G = R.G; if (!G) return null;
    const lastSong = G.pile.map(c => c.k).lastIndexOf('song');
    const mine = G.log.filter(l => l.pid === pid && l.card.k === 'song');
    return {
      me: pid, level: G.level, rules: G.rules, turn: G.turn, dir: G.dir, pendingDraw: G.pendingDraw, pendingSkip: G.pendingSkip, wish: G.wish, open: G.open,
      extra: G.extra, drewThisTurn: G.drewThisTurn, lastDrawn: G.lastDrawn ?? null, winner: G.winner, roundPoints: G.roundPoints || 0, dry: !!G.dry, drawN: G.draw.length, moves: G.log.length,
      pile: G.pile.slice(Math.max(0, Math.min(lastSong, G.pile.length - 3))), seen: G.seen[pid] || {}, right: { r: mine.filter(l => l.ok).length, n: mine.length },
      players: G.players.map(p => ({ id: p.id, name: p.name, emoji: p.emoji, bot: p.bot, called: p.called, hand: p.id === pid ? p.hand.map(c => this.hide(pid, c)) : p.hand.length,
        catchable: this.catchable(p), away: !R.seats[p.id].bot && this.botControlled(p.id) })),
    };
  }
  /** Was man auf einer eigenen verdeckten Karte nicht sieht, bekommt das Handy auch nicht (sonst könnte man nachsehen):
   *  „Normal“ Jahr und Land, „Schwer“ dazu das Genre – bis die Karte einmal aufgedeckt wurde */
  hide(pid, c) {
    const G = this.room.G;
    if (!c || c.k !== 'song' || G.level === 'easy' || G.seen[pid]?.[c.id]) return c;
    const { y, dec, u, l, ...rest } = c;
    if (G.level === 'hard') delete rest.g;
    return rest;
  }
  stateFor(pid) {
    const R = this.room;
    return { t: 'state', phase: R.phase, code: R.code, me: pid, host: R.host, seats: this.publicSeats(), opt: R.opt, match: R.match, view: R.phase === 'play' ? this.viewFor(pid) : null };
  }
  broadcast(fn) { for (const ws of this.sockets()) this.send(ws, fn(ws.deserializeAttachment().pid)); }
  broadcastState() { this.broadcast(pid => this.stateFor(pid)); }
  /** Anwesenheit / „Erwischt!“-Knopf geändert – ohne Animation */
  presence() {
    const R = this.room;
    this.hostCheck();
    if (R.phase === 'lobby') return this.broadcastState();
    this.broadcast(pid => ({ t: 'upd', view: this.viewFor(pid), seats: this.publicSeats(), host: R.host, match: R.match }));
  }
  /** Ein Zug: jeder bekommt ihn (gezogene Karten nur der, der sie zieht) mit seinem neuen Stand */
  emit(ev) {
    const R = this.room, G = R.G, now = Date.now();
    this.emits = (this.emits || 0) + 1;
    for (const p of G.players) {   // Uhr für „Zugabe!“ vergessen
      if (p.hand.length === 1 && !p.called) { if (!p.oneAt) p.oneAt = now; } else { p.oneAt = 0; p.forgot = false; }
    }
    const own = ev.k === 'catch' ? ev.victim : ev.pid;
    this.broadcast(pid => {
      const e = { ...ev };
      if (own !== pid) { if (e.cards) e.cards = e.cards.length; if (e.penalty) e.penalty = e.penalty.length; }
      else { if (Array.isArray(e.cards)) e.cards = e.cards.map(c => this.hide(pid, c)); if (Array.isArray(e.penalty)) e.penalty = e.penalty.map(c => this.hide(pid, c)); }
      return { t: 'ev', ev: e, view: this.viewFor(pid), match: R.match };
    });
    // Zeit, die die Handys zum Zeigen brauchen, plus kurzes „Überlegen“ des nächsten Computer-Gegners
    const n = (ev.cards || ev.penalty || []).length;
    const anim = { play: ev.ok ? 1500 + (ev.effects.length ? 500 : 0) : 3600 + n * 250, draw: ev.skip ? 800 : 700 + n * 450, pass: 700, encore: 300, catch: 1200 + n * 400 }[ev.k] || 0;
    R.nextMove = Math.max(R.nextMove || 0, now) + anim + (ev.k === 'encore' ? 0 : 1150 + Math.random() * 550);
  }

  // ---------- Wecker (Computer-Gegner, Vertretung, „Erwischt!“, Aufräumen) ----------
  schedule() {
    const R = this.room, T = [], now = Date.now();
    if (R.phase === 'play' && R.G && R.G.winner == null) {
      const G = R.G, pid = G.turn, s = R.seats[pid];
      if (s.bot || s.left) T.push({ k: 'move', at: Math.max(now, R.nextMove || 0) });
      else if (!s.on) T.push({ k: 'move', at: Math.max(now, R.nextMove || 0, s.off + AWAY_MS) });
      else { const seen = this.seenOf(pid); if (seen) T.push({ k: 'move', at: Math.max(now, R.nextMove || 0, seen + SILENT_MS + 50) }); }   // still geworden? (sonst neu geplant)
      for (const p of G.players) {
        if (!p.oneAt || this.botControlled(p.id) || p.called || p.hand.length !== 1) continue;
        if (now < p.oneAt + GRACE) T.push({ k: 'tick', at: p.oneAt + GRACE });
        if (G.players.some(q => q.id !== p.id && this.botControlled(q.id))) T.push({ k: 'catch', pid: p.id, at: p.oneAt + (G.level === 'hard' ? 3000 : 4000) });
      }
    }
    // jemand ohne Verbindung wird gleich vertreten bzw. gibt den Gastgeber ab (auch in Lobby und Ergebnis) → die anderen sollen das sehen
    for (const x of R.seats) if (!x.bot && !x.on && !x.left && now < x.off + AWAY_MS) T.push({ k: 'tick', at: x.off + AWAY_MS + 50 });
    T.push({ k: 'expire', at: R.touched + IDLE });
    R.timers = T;
    return Math.min(...T.map(t => t.at));
  }
  async commit(touch = true) {
    const R = this.room; if (!R) return;
    if (touch) R.touched = Date.now();
    const at = this.schedule();
    await this.save();
    await this.ctx.storage.setAlarm(at);
  }
  async alarm() {
    const R = await this.load(); if (!R) return;
    const now = Date.now();
    if (now >= R.touched + IDLE) {
      for (const ws of this.ctx.getWebSockets()) { this.send(ws, { t: 'err', e: 'gone' }); try { ws.close(1000, 'gone'); } catch {} }
      this.room = null; await this.ctx.storage.deleteAll(); return;
    }
    let tick = false;
    try {
      for (const t of (R.timers || []).filter(t => t.at <= now + 30)) {
        if (t.k === 'tick') { tick = true; continue; }
        if (!R.G || R.G.winner != null) break;
        if (t.k === 'move' && this.botControlled(R.G.turn)) this.botTurn();
        else if (t.k === 'catch') this.botCatch(t.pid);
      }
    } catch (e) { console.error('encore alarm', e); this.room = undefined; await this.load(); return this.commit(false); }
    if (tick) this.presence();
    await this.commit(false);
  }
}
