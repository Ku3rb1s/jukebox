// Bingo-Raum durchspielen: Spielleiter und Mitspieler über WebSocket gegen den LOKALEN Worker (Rechte, Schließen, Melden, Angriffe).
// Vorher im Ordner worker: npx wrangler dev --port 8798 --local   Dann: node scripts/test-bingo-room.mjs
const B = process.env.MB_API || 'http://127.0.0.1:8798', W = B.replace(/^http/, 'ws'), ORIGIN = 'http://localhost:8888';
let failed = 0, mid = 0;
const ok = (c, msg) => { if (!c) failed++; console.log((c ? '✓ ' : '✗ ') + msg); };
const key = () => 'k' + crypto.randomUUID().replace(/-/g, '');
function client(code, k) {
  const ws = new WebSocket(`${W}/mb/ws/${code}`, { headers: { Origin: ORIGIN } });
  const waits = new Map(), docs = [], pushes = []; let hi = null, ready;
  const opened = new Promise(r => ready = r);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', key: k, t0: Date.now() }));
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'hi') hi = m;
    if (m.t === 'doc') { docs.push(m.v); ready(); }
    if (m.t === 'w') pushes.push(m.u);
    if ((m.t === 'ok' || m.t === 'no') && waits.has(m.id)) { waits.get(m.id)(m.t === 'ok' ? 'ok' : m.e); waits.delete(m.id); }
  };
  const send = (t, p, v) => new Promise(r => { const id = ++mid; waits.set(id, r); ws.send(JSON.stringify({ t, p, v, id })); setTimeout(() => { if (waits.has(id)) { waits.delete(id); r('timeout'); } }, 4000); });
  return { ws, opened, send, pushes, get uid() { return hi?.uid; }, close: () => ws.close() };
}
const hostKey = key();
const r = await fetch(B + '/mb/room', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify({ key: hostKey }) });
const { code } = await r.json(); ok(r.ok && /^[A-Z0-9]{4}/.test(code || ''), 'Lobby angelegt: ' + code);
const host = client(code, hostKey); await host.opened;
const bingo = { g: 'g1', s: 4, k: { a: { i: 'decade', n: 'Jahrzehnt' }, b: { i: 'artist', n: 'Interpret' } } };
ok(await host.send('set', 'bingo', bingo) === 'ok', 'Spielleiter legt Bingo-Karten an');
ok(await host.send('set', 'round', { n: 1, i: 'decade', ph: 'p' }) === 'ok', 'Spielleiter startet Runde');
const pa = client(code, key()), pb = client(code, key()), tv = client(code, null);
await Promise.all([pa.opened, pb.opened, tv.opened]);
ok(await pa.send('set', `players/${pa.uid}`, { name: 'Lisa', num: 1234, on: true, joined: { '.sv': 'timestamp' } }) === 'ok', 'Mitspielerin Lisa tritt bei');
ok(await pb.send('set', `players/${pb.uid}`, { name: 'Max', num: 2345, on: true }) === 'ok', 'Mitspieler Max tritt bei');
ok(await pa.send('set', `players/${pa.uid}/marks`, [3, 7]) === 'ok', 'Lisa markiert Felder');
ok(await pa.send('set', `players/${pa.uid}/guess`, { t: 'ABBA', n: 1 }) === 'ok', 'Lisa gibt Tipp ab');
ok(await pa.send('set', `players/${pb.uid}/marks`, [1]) === 'denied', 'Lisa darf Max’ Karte nicht ändern');
ok(await pa.send('set', 'round', { n: 9 }) === 'denied', 'Mitspielerin darf die Runde nicht ändern');
ok(await pa.send('set', 'lock', true) === 'denied', 'Mitspielerin darf die Lobby nicht schließen');
ok(await pa.send('set', `players/${pa.uid}/ok`, true) === 'denied', 'Mitspielerin darf ihr Bingo nicht selbst bestätigen');
ok(await tv.send('set', `players/x/name`, 'TV') === 'denied', 'Fernseher (ohne Schlüssel) darf nichts schreiben');
ok(await pa.send('set', `players/${pa.uid}/marks`, Array(30).fill(1)) === 'invalid', 'zu viele Markierungen abgelehnt');
ok(await pa.send('set', `players/${pa.uid}/name`, 'x'.repeat(30)) === 'invalid', 'zu langer Name abgelehnt');
ok(await pa.send('set', '__proto__/lock', true) === 'bad', 'Angriff über __proto__ abgelehnt');
ok(await host.send('set', `players/${pa.uid}/ok`, true) === 'ok', 'Spielleiter bestätigt Lisas Bingo');
ok(await host.send('set', 'lock', true) === 'ok', 'Spielleiter schließt die Lobby');
const pc = client(code, key()); await pc.opened;
ok(await pc.send('set', `players/${pc.uid}`, { name: 'Fremd', num: 3456 }) === 'locked', 'geschlossene Lobby: Neuer wird abgewiesen');
ok(await pb.send('set', `players/${pb.uid}/marks`, [2]) === 'ok', 'geschlossene Lobby: Max spielt weiter');
ok(await host.send('set', 'lock', null) === 'ok', 'Spielleiter öffnet wieder');
ok(await pc.send('set', `players/${pc.uid}`, { name: 'Neu', num: 3456 }) === 'ok', 'offene Lobby: Neue kann beitreten');
ok(await host.send('set', `players/${pc.uid}`, null) === 'ok', 'Spielleiter entfernt einen Mitspieler');
ok(await pb.send('set', `players/${pb.uid}`, null) === 'ok', 'Max verlässt die Lobby selbst');
await new Promise(r => setTimeout(r, 300));
const seen = tv.pushes.flat().map(([p]) => p);
ok(seen.some(p => p === `players/${pa.uid}`) && seen.includes('lock'), 'Fernseher bekommt Änderungen live (Mitspieler, Schließen): ' + [...new Set(seen)].length + ' Bereiche');
ok(!pa.pushes.flat().some(([p]) => p === '__proto__'), 'abgelehnte Schreibversuche werden nicht verteilt');
for (const c of [host, pa, pb, pc, tv]) c.close();
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : '\nAlles in Ordnung');
process.exit(failed ? 1 : 0);
