// Geo-Party-Raum: Entfernen durch den Host und Wortfilter für Namen, gegen den LOKALEN Worker.
// Vorher im Ordner worker: npx wrangler dev --port 8798 --local   Dann: node scripts/test-geo-kick.mjs
const B = process.env.GEO_API || 'http://127.0.0.1:8798', ORIGIN = 'https://jukeboxquiz.de';
let failed = 0, mid = 0;
const ok = (c, msg) => { if (!c) failed++; console.log((c ? '✓ ' : '✗ ') + msg); };
const key = () => 'k' + crypto.randomUUID().replace(/-/g, ''), sleep = ms => new Promise(r => setTimeout(r, ms));
async function client(code, k) {
  const ws = new WebSocket(`${B.replace(/^http/, 'ws')}/geo/ws/${code}`, { headers: { Origin: ORIGIN } }), c = { ws, msgs: [], waits: new Map(), closed: null };
  const first = new Promise(r => { c.first = r; });
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', key: k, t0: Date.now() }));
  ws.onclose = e => { c.closed = e.code; c.first(); };
  ws.onmessage = e => {
    const m = JSON.parse(e.data); c.msgs.push(m);
    if (m.t === 'hi') c.uid = m.uid;
    if (m.t === 'doc') { c.doc = m.v; c.first(); }
    if (m.t === 'ok' || m.t === 'no') c.waits.get(m.id)?.(m.t === 'ok' ? 'ok' : m.e);
  };
  c.send = (t, p, v) => new Promise(r => { const id = ++mid; c.waits.set(id, r); ws.send(JSON.stringify({ t, p, v, id })); setTimeout(() => r('timeout'), 2000); });
  c.join = name => c.send('set', `players/${c.uid}`, { name, on: true });
  c.last = path => c.msgs.filter(m => m.t === 'w').flatMap(m => m.u).filter(([p]) => p === path).at(-1);
  await first; return c;
}
const post = body => fetch(B + '/geo/room', { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: ORIGIN }, body: JSON.stringify(body) });
const hk = key(), { code } = await (await post({ key: hk })).json();
const h = await client(code, hk), ka = key(), a = await client(code, ka), a2 = await client(code, ka), b = await client(code, key());

for (const n of ['Hurensohn', '🦊 Hurensohn', 'F1ck dich', 'www.x.de', '🐸 N4zi']) ok(await a.join(n) === 'invalid', 'Name abgelehnt');
for (const n of ['A', '🦊 Ö', '🏳️‍🌈 Ignazio', 'Lisa']) ok(await a.join(n) === 'ok', 'Name erlaubt: ' + n);
ok(await a.send('set', `players/${a.uid}/name`, 'Wichser') === 'invalid', 'umbenennen geht auch nicht am Filter vorbei');
ok(await b.join('Max') === 'ok' && await h.join('Host') === 'ok', 'Max und Host dabei');
await a.send('od', `players/${a.uid}/on`, false);
await h.send('upd', '', { phase: 'q', n: 1, q: { k: 'pin', t: 'Wien' } });
for (const c of [a, b]) await c.send('set', `guesses/${c.uid}`, { n: 1, lon: 16, lat: 48 });

ok(await b.send('kick', a.uid) === 'denied', 'Mitspieler dürfen nicht entfernen');
ok(await h.send('kick', h.uid) === 'bad' && await h.send('kick', 'x'.repeat(28)) === 'bad' && await h.send('kick', null) === 'bad' && await h.send('kick', '__proto__') === 'bad', 'sich selbst, Fremde und Unsinn: abgelehnt');
ok(await h.send('kick', a.uid) === 'ok', 'Host entfernt Lisa');
await sleep(400);
ok(a.closed === 4404 && a2.closed === 4404, 'alle Verbindungen von Lisa sind zu');
ok(a.msgs.some(m => m.t === 'err' && m.e === 'kicked') && a.msgs.at(-1).t === 'doc' && a.msgs.at(-1).v === null, 'neue App: „kicked“, alte App: Raum weg');
ok(b.last(`players/${a.uid}`)?.[1] === null && b.last(`guesses/${a.uid}`)?.[1] == null, 'für Max ist Lisa samt Tipp weg');
const back = await client(code, ka); await sleep(200);
ok(back.closed === 4404 && back.doc === null, 'Lisa kommt nicht zurück');
ok(b.closed === null && await b.send('set', `players/${b.uid}/on`, true) === 'ok', 'Max spielt weiter');
const fresh = await client(code, key());
ok(Object.keys(fresh.doc.players).length === 2 && await fresh.join('Neu') === 'ok', 'andere können weiter beitreten');
ok(await h.send('upd', '', { phase: 'rev', ans: { lon: 16.4, lat: 48.2 } }) === 'ok', 'Runde geht normal zu Ende');
await h.send('set', '', null); await sleep(200);
ok((await post({ key: ka, code })).ok, 'Raum zu: Lisa kann mit dem Code selbst einen neuen Raum anlegen');
const own = await client(code, ka); ok(own.doc?.host === own.uid, 'und ist dort Host, die Sperre galt nur im alten');
await own.send('set', '', null);
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : '\nAlles in Ordnung'); process.exit(failed ? 1 : 0);
