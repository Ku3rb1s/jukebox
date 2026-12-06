// Geo-Party: sehen Mitspieler, ob der Host verbunden ist? (Nachricht { t: 'host', on }, Audit G10, 6.12.2026)
// Vorher im Ordner worker: npx wrangler dev --port 8798 --local   Dann: node scripts/test-geo-host.mjs
const B = process.env.GEO_API || 'http://127.0.0.1:8798', W = B.replace(/^http/, 'ws'), ORIGIN = 'http://localhost:8898';
let failed = 0;
const ok = (c, msg) => { if (!c) failed++; console.log((c ? '✓ ' : '✗ ') + msg); };
const key = () => 'k' + crypto.randomUUID().replace(/-/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function client(code, k) {
  const ws = new WebSocket(`${W}/geo/ws/${code}`, { headers: { Origin: ORIGIN } });
  const host = []; let ready;
  const opened = new Promise(r => ready = r);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', key: k, t0: Date.now() }));
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 'doc') ready(); if (m.t === 'host') host.push(m.on); };
  return { opened, host, last: () => host.at(-1), close: () => ws.close() };
}

const hostKey = key();
const { code } = await (await fetch(B + '/geo/room', { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: ORIGIN }, body: JSON.stringify({ key: hostKey }) })).json();
const h = client(code, hostKey); await h.opened;
const p = client(code, key()), tv = client(code, null);
await Promise.all([p.opened, tv.opened]); await sleep(200);
ok(p.last() === true && tv.last() === true, 'Mitspieler und Fernseher: Host ist da');
ok(h.last() === true, 'Host bekommt selbst „da“');

h.close(); await sleep(600);
ok(p.last() === false && tv.last() === false, 'Host trennt → alle erfahren „Host ist nicht da“');

const p2 = client(code, key()); await p2.opened; await sleep(200);
ok(p2.host.length === 1 && p2.last() === false, 'wer später kommt, sieht gleich „Host ist nicht da“');

const h2 = client(code, hostKey); await h2.opened; await sleep(400);
ok(p.last() === true && p2.last() === true && tv.last() === true, 'Host kommt zurück → alle erfahren „da“');

const h3 = client(code, hostKey); await h3.opened; await sleep(200);
h2.close(); await sleep(600);
ok(p.last() === true, 'Host mit zwei Verbindungen: eine schließt → bleibt „da“');

p.close(); await sleep(400);
ok(p2.last() === true, 'Mitspieler geht → keine falsche Meldung');

for (const c of [h3, p2, tv]) c.close();
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : '\nAlles in Ordnung');
process.exit(failed ? 1 : 0);
