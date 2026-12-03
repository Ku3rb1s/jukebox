// Abgleich zwischen Geräten durchspielen – echtes shared/js/sync.js in mehreren simulierten Geräten gegen den LOKALEN Worker.
// Vorher im Ordner worker:  npx wrangler d1 execute jukebox-sync --local --file schema.sql   (einmalig)
//                           npx wrangler dev --port 8798 --local
// Dann:                     node scripts/test-sync.mjs
// (Höchstens 3 neue Codes pro Anschluss und Tag – lokal ggf. vorher: npx wrangler d1 execute jukebox-sync --local --command "DELETE FROM limits")
import vm from 'node:vm'; import fs from 'node:fs';
const API = process.env.SYNC_API || 'http://127.0.0.1:8798/sync/';
const SRC = fs.readFileSync(new URL('../shared/js/sync.js', import.meta.url), 'utf8').replace('https://jukebox-sync.ku3rb1s.workers.dev/sync/', API);
function device(name) {
  const store = new Map();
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

console.log('— Verbinden, Zusammenführen, Abmelden, Code wechseln, Löschen');
{
const A = device('A'), B = device('B'), C = device('C');
A.set('jb.profile', { name: 'Anna', emoji: '🎧' }); A.set('mq.theme', 'ozean'); A.set(R, 1000);
const code = await A.Sync.create(); ok(!!code, 'A: Code erstellt ' + code);
await A.Sync.syncNow();
// Zurücksetzen der Needle-Drop-Rekorde auf A (Löschmarke), danach neuer kleiner Rekord
A.localStorage.removeItem(R); A.Sync.reset('mq.best2.'); await sleep(50); await A.Sync.syncNow();
await sleep(1100); A.set(R, 500); await A.Sync.syncNow();
// B: eigenes Gerät mit eigenem (höherem) Rekord und eigenem Profil, verbindet sich danach
B.set('jb.profile', { name: 'Bert', emoji: '🎸' }); B.set(R, 2000); B.set('mq.stats', { games: 5 });
await B.Sync.join(code);
ok(B.get(R) === 2000, 'B behält eigenen Rekord nach dem Verbinden (Löschmarke älter): ' + B.get(R));
ok(B.get('jb.profile')?.name === 'Anna', 'B übernimmt Profil vom Code (latest): ' + B.get('jb.profile')?.name);
ok(B.get('mq.theme') === 'ozean', 'B übernimmt Design: ' + B.get('mq.theme'));
await A.Sync.syncNow();
ok(A.get(R) === 2000, 'A bekommt den höheren Rekord von B: ' + A.get(R));
// Statistik je Gerät, zusammengezählt
A.set('mq.stats', { games: 3 }); await A.Sync.syncNow(); await B.Sync.syncNow();
const v = B.Sync.view('mq.stats', B.get('mq.stats'));
ok(v?.games === 8, 'Statistik über beide Geräte zusammengezählt: ' + JSON.stringify(v));
// Profiländerung auf B kommt auf A an
await sleep(1100); B.set('jb.profile', { name: 'Anna B', emoji: '🎧' }); await B.Sync.syncNow(); await A.Sync.syncNow();
ok(A.get('jb.profile')?.name === 'Anna B', 'Profiländerung B → A: ' + A.get('jb.profile')?.name);
// Gerät abmelden
const devs = A.Sync.devices(); const bDev = devs.find(d => !d.me);
ok(devs.length === 2 && !!bDev, 'Geräteliste auf A: ' + devs.map(d => d.name).join(' | '));
ok(await A.Sync.removeDevice(bDev.id), 'A meldet B ab');
await B.Sync.syncNow();
ok(!B.Sync.status().connected && B.Sync.wasRemoved(), 'B ist getrennt und weiß, dass es abgemeldet wurde');
// C verbindet sich, dann Code wechseln auf A
await C.Sync.join(code); ok(C.Sync.status().connected, 'C verbunden');
const neu = await A.Sync.changeCode(); ok(!!neu && neu !== code, 'A wechselt den Code: ' + neu);
await A.Sync.syncNow(); ok(A.Sync.status().connected && !A.Sync.status().err, 'A arbeitet mit neuem Code weiter (rev): ' + JSON.stringify(A.Sync.status()));
await C.Sync.syncNow(); ok(C.Sync.status().err === 'gone', 'C sieht „Code gilt nicht mehr“: ' + JSON.stringify(C.Sync.status()));
await C.Sync.join(neu); ok(C.get(R) === 2000, 'C mit neuem Code: Rekord da ' + C.get(R));
// Code löschen
ok((await A.Sync.wipe()) !== false, 'A löscht den Code');
await C.Sync.syncNow(); ok(C.Sync.status().err === 'gone' || !C.Sync.status().connected, 'C merkt das Löschen: ' + JSON.stringify(C.Sync.status()));
}
console.log('— Zurücksetzen gilt für verbundene Geräte');
{
const A = device('A'), D = device('D');
A.set(R, 900); const code = await A.Sync.create(); await A.Sync.syncNow();
D.set(R, 1500); await D.Sync.join(code); await A.Sync.syncNow();
ok(A.get(R) === 1500 && D.get(R) === 1500, 'beide 1500 vor dem Zurücksetzen');
await sleep(1100);
A.localStorage.removeItem(R); A.Sync.reset('mq.best2.'); await A.Sync.syncNow();
await D.Sync.syncNow();
ok(D.get(R) == null, 'Zurücksetzen auf A löscht den Rekord auch auf dem verbundenen D: ' + D.get(R));
await sleep(1100); D.set(R, 300); await D.Sync.syncNow(); await A.Sync.syncNow();
ok(A.get(R) === 300, 'neuer Rekord nach dem Zurücksetzen kommt an: ' + A.get(R));
}
console.log('— Besondere Regeln (Advent, Avatare, Erfolge, Tage)');
{
const A = device('A'), B = device('B');
const code = await A.Sync.create(); await B.Sync.join(code);
A.set('ot.advent', { '2026.1': 3, '2026.2': 0 }); B.set('ot.advent', { '2026.1': 1, '2026.2': 2, '2026.3': 0 });
A.set('jb.avatars', { '🎅': 1 }); B.set('jb.avatars', { '🦌': 1 });
A.set('mq.ach', { first: 1 }); B.set('mq.ach', { flash: 1 });
A.set('gr.daily.2026-12-03', { final: 7, done: true }); B.set('gr.daily.2026-12-03', { final: 12, done: true, late: true });
A.set('mq.daily', { '2026-12-01': { score: 1200 } }); B.set('mq.daily', { '2026-12-02': { score: 900 } });
await A.Sync.syncNow(); await B.Sync.syncNow(); await A.Sync.syncNow();
const adv = A.get('ot.advent');
ok(adv['2026.1'] === 3 && adv['2026.2'] === 2 && adv['2026.3'] === 0, 'Advent: je Türchen der beste Wert, 0 (geöffnet) bleibt: ' + JSON.stringify(adv));
ok(JSON.stringify(Object.keys(A.get('jb.avatars')).sort()) === JSON.stringify(['🎅','🦌'].sort()), 'Avatare vereinigt: ' + JSON.stringify(A.get('jb.avatars')));
ok(A.get('mq.ach').first && A.get('mq.ach').flash, 'Erfolge vereinigt: ' + JSON.stringify(A.get('mq.ach')));
const gd = A.get('gr.daily.2026-12-03');
ok(gd.final === 7 && !gd.late, 'Gold-Record-Tag: am Tag gespielt schlägt nachgespielt: ' + JSON.stringify(gd));
const md = A.get('mq.daily');
ok(md['2026-12-01'] && md['2026-12-02'], 'Needle-Drop-Tage zusammengeführt: ' + Object.keys(md).join(','));
}
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : '\nAlles in Ordnung');
process.exit(failed ? 1 : 0);
