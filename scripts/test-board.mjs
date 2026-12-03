// Bestenliste Ende zu Ende: Spielstände im Speicher eines simulierten Geräts → sync.js (BOARD/boardSend) → LOKALER Worker → Liste.
// Vorher im Ordner worker: npx wrangler dev --port 8798 --local   Dann: node scripts/test-board.mjs
import vm from 'node:vm'; import fs from 'node:fs';
const API = process.env.SYNC_API || 'http://127.0.0.1:8798/sync/';
const SRC = fs.readFileSync(new URL('../shared/js/sync.js', import.meta.url), 'utf8').replace('https://jukebox-sync.ku3rb1s.workers.dev/sync/', API);
function device(name, init = {}) {
  const store = new Map(Object.entries(init).map(([k, v]) => [k, JSON.stringify(v)]));
  const localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), key: i => [...store.keys()][i] ?? null, get length() { return store.size; }, clear() { store.clear(); } };
  const et = new EventTarget(), doc = new EventTarget(); doc.visibilityState = 'visible';
  const ctx = { localStorage, fetch, crypto, TextEncoder, TextDecoder, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, console, CompressionStream, DecompressionStream, Response, Blob, location: { hostname: 'localhost' },
    navigator: { userAgent: 'Mozilla/5.0 (Macintosh) Chrome/130 ' + name, onLine: true, maxTouchPoints: 0 }, document: doc, CustomEvent, Event, btoa, atob, URL };
  ctx.self = ctx; ctx.addEventListener = et.addEventListener.bind(et); ctx.dispatchEvent = et.dispatchEvent.bind(et); ctx.removeEventListener = et.removeEventListener.bind(et);
  vm.createContext(ctx); vm.runInContext(SRC, ctx);
  ctx.Sync = vm.runInContext('Sync', ctx);
  ctx.set = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  ctx.get = k => { const v = localStorage.getItem(k); return v == null ? null : JSON.parse(v); };
  return ctx;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const ok = (c, msg) => { if (!c) failed++; console.log((c ? '✓ ' : '✗ ') + msg); };
const R = 'mq.best2.80s.normal.5.classic.search';


const LB = API.replace(/sync\/$/, 'lb/');
const mine = r => r?.top?.find(x => x.me) || (r?.me && typeof r.me === 'object' ? r.me : null);   // eigene Zeile: in der Liste (me: true) oder darunter
const post = async (p, b) => (await fetch(LB + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
const berlin = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }), local = new Date().toLocaleDateString('sv-SE');
const A = device('A', { 'hub.lbApi': LB });   // Adresse liest sync.js beim Laden
const code = await A.Sync.create(); const id = await A.Sync.idOf(code);
ok((await post('join', { id, name: 'Testerin', emoji: '🎧' })).ok, 'Bestenliste: mitgemacht');
A.set('jb.lbOn', true); A.set('hub.lb', { id, on: true });
// Spielstände wie in den Spielen gespeichert
A.set('mq.daily', { [berlin]: { score: 450, items: [] } });
A.set('mq.best2.80s.normal.5.classic.search', 1800);
A.set('mq.best2.90s.normal.5.classic.search.hook', 2900);      // Refrain-Start: darf NICHT in die Bestenliste
A.set('gr.daily.' + local, { final: 12, done: true });
A.set('hom.daily.' + berlin, { score: 1340, done: true });
A.set('hom.dailyLog', { [berlin]: 1340 });
A.set('oon.best2.all.normal.show', 23);
A.set('oon.best2.d80.normal.show', 99);                           // nicht „Alle“: darf NICHT zählen
await A.Sync.syncNow();
await A.Sync.boardSend();
const day = await post('list', { id, game: 'needle-drop' });
ok(mine(day)?.score === 450, 'Needle Drop Tag: 450 Punkte (50er-Schritt) angekommen: ' + JSON.stringify(mine(day)?.score));
const gr = await post('list', { id, game: 'gold-record' });
ok(mine(gr)?.score === 12, 'Gold Record Tag: Stufe 12: ' + mine(gr)?.score);
const hm = await post('list', { id, game: 'hit-or-miss' });
ok(mine(hm)?.score === 1340, 'Hit or Miss Tag: 1340: ' + mine(hm)?.score);
const nd80 = await post('list', { id, game: 'needle-drop', kind: 'high', cat: '80s.normal.5' });
ok(mine(nd80)?.score === 1800, 'Needle Drop Rekord 80er: 1800: ' + mine(nd80)?.score);
const nd90 = await post('list', { id, game: 'needle-drop', kind: 'high', cat: '90s.normal.5' });
ok(!mine(nd90), 'Refrain-Rekord (90er) NICHT in der Bestenliste: ' + JSON.stringify(mine(nd90)));
const oon = await post('list', { id, game: 'older-or-newer', kind: 'high', cat: 'normal.show' });
ok(mine(oon)?.score === 23, 'Older or Newer „Alle“: 23 (nicht die 99 aus den 80ern): ' + mine(oon)?.score);
const stk = await post('list', { id, game: 'hit-or-miss', kind: 'streak' });
ok(mine(stk)?.score === 1, 'Serie Hit or Miss: 1: ' + JSON.stringify(mine(stk)?.score));
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : '\nAlles in Ordnung');
process.exit(failed ? 1 : 0);
