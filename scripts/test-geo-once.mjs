// Audit O6: eine Party-/Duell-Runde wird im Raum nur einmal aufgelöst – gegen den LOKALEN Worker.
// Vorher im Ordner worker: npx wrangler dev --port 8798 --local   Dann: node scripts/test-geo-once.mjs  (anderer Port: GEO_API=http://127.0.0.1:8799)
// Fälle: doppelt gesendet (gleiche Auflöse-ID), ältere Clients ohne ID, Timeout + Neuverbindung, zwei Host-Verbindungen gleichzeitig,
// verspätetes Auflösen einer alten Runde, alte Frage öffnet eine aufgelöste Runde nicht wieder, Duell-Schaden, neue Partie über die Lobby.
const B = process.env.GEO_API || 'http://127.0.0.1:8798', W = B.replace(/^http/, 'ws'), ORIGIN = 'http://localhost:8898';
let failed = 0, mid = 0;
const ok = (c, msg) => { if (!c) failed++; console.log((c ? '✓ ' : '✗ ') + msg); };
const key = () => 'k' + crypto.randomUUID().replace(/-/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function client(code, k) {
  const ws = new WebSocket(`${W}/geo/ws/${code}`, { headers: { Origin: ORIGIN } });
  const waits = new Map(); let hi = null, ready, doc = null;
  const opened = new Promise(r => ready = r);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', key: k, t0: Date.now() }));
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'hi') hi = m;
    if (m.t === 'doc') { doc = m.v; ready(); }
    if (m.t === 'w') for (const [p, v] of m.u) {   // Teil-Änderungen wie im Spiel in den Stand einsetzen
      if (p === '') { doc = v; continue; }
      const s = p.split('/'); doc = doc || {}; let o = doc;
      for (const k of s.slice(0, -1)) o = o[k] = o[k] && typeof o[k] === 'object' ? o[k] : {};
      if (v == null) delete o[s.at(-1)]; else o[s.at(-1)] = v;
    }
    if ((m.t === 'ok' || m.t === 'no') && waits.has(m.id)) { waits.get(m.id)(m.t === 'ok' ? (m.dup ? 'dup:' + m.dup : 'ok') : m.e); waits.delete(m.id); }
  };
  /** extra = rn/rid wie die neuen Clients; noWait = senden und nicht auf die Antwort warten (Verbindung bricht gleich ab) */
  const send = (t, p, v, extra = {}, noWait = false) => new Promise(r => {
    const id = ++mid; if (!noWait) waits.set(id, r);
    ws.send(JSON.stringify({ ...extra, t, p, v, id }));
    if (noWait) r('sent'); else setTimeout(() => { if (waits.has(id)) { waits.delete(id); r('timeout'); } }, 4000);
  });
  return { ws, opened, send, get uid() { return hi?.uid; }, get doc() { return doc; }, close: () => ws.close() };
}
async function room() {
  const hostKey = key();
  const r = await fetch(B + '/geo/room', { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: ORIGIN }, body: JSON.stringify({ key: hostKey }) });
  const { code } = await r.json();
  const host = client(code, hostKey); await host.opened;
  const pa = client(code, key()); await pa.opened;
  await pa.send('set', `players/${pa.uid}`, { name: 'Lisa', on: true });
  return { code, hostKey, host, pa };
}
const ask = (h, n) => h.send('upd', '', { phase: 'q', n, q: { k: 'pin', t: 'Paris', id: 'c-paris' }, ans: null, guesses: null, res: null });
/** so löst der Host auf: Punkte als neue Summe aus SEINEM Stand (wie Party.swift / party.js) */
const reveal = (h, uid, score, pts, extra) => h.send('upd', '', { phase: 'rev', ans: { lon: 2.35, lat: 48.86, t: 'Paris' }, [`res/${uid}`]: { pts, km: 10 }, [`players/${uid}/score`]: score + pts }, extra);
const fresh = async code => { const t = client(code, null); await t.opened; await sleep(50); const d = t.doc; t.close(); return d; };
const scoreOf = (d, uid) => d?.players?.[uid]?.score ?? 0;

// ---------- 1. doppelt gesendet (gleiche Auflöse-ID) ----------
{
  const { code, host, pa } = await room();
  await ask(host, 1); await pa.send('set', `guesses/${pa.uid}`, { n: 1, lon: 2.3, lat: 48.8 });
  const x = { rn: 1, rid: 'r-1-a' };
  const [a, b] = await Promise.all([reveal(host, pa.uid, 0, 990, x), reveal(host, pa.uid, 0, 990, x)]);
  ok(a === 'ok' && b === 'dup:same', `doppelt gesendet: erst ok, dann „schon aufgelöst“ (${a}, ${b})`);
  ok(scoreOf(await fresh(code), pa.uid) === 990, 'doppelt gesendet: Punkte einfach (990)');
  host.close(); pa.close();
}
// ---------- 2. ältere Clients ohne rn/rid ----------
{
  const { code, host, pa } = await room();
  await ask(host, 1); await pa.send('set', `guesses/${pa.uid}`, { n: 1, lon: 2.3, lat: 48.8 });
  const a = await reveal(host, pa.uid, 0, 800), b = await reveal(host, pa.uid, 0, 800);
  ok(a === 'ok' && b === 'dup:resolved', `ohne Auflöse-ID (alter Build): erstes gilt, zweites ruhig abgefangen (${a}, ${b})`);
  ok(scoreOf(await fresh(code), pa.uid) === 800, 'ohne Auflöse-ID: Punkte einfach (800)');
  ok(host.doc?.phase === 'rev' && scoreOf(host.doc, pa.uid) === 800, 'Absender hat den gespeicherten Stand bekommen');
  ok(await ask(host, 2) === 'ok', 'alter Build: nächste Frage geht normal');
  host.close(); pa.close();
}
// ---------- 3. Timeout + Neuverbindung ----------
{
  const { code, hostKey, host, pa } = await room();
  await ask(host, 1); await pa.send('set', `guesses/${pa.uid}`, { n: 1, lon: 2.3, lat: 48.8 });
  const x = { rn: 1, rid: 'r-1-t' };
  await reveal(host, pa.uid, 0, 700, x, true); host.close();          // Antwort kommt nie an (Verbindung weg)
  await sleep(150);
  const h2 = client(code, hostKey); await h2.opened;
  const again = await reveal(h2, pa.uid, 0, 700, x);                     // Wiederholung mit altem Stand (score 0) und derselben ID
  ok(again === 'dup:same', `Timeout + Neuverbindung: Wiederholung abgefangen (${again})`);
  const other = await reveal(h2, pa.uid, 0, 700, { rn: 1, rid: 'r-1-neu' });
  ok(other === 'dup:resolved', `… auch mit neuer Auflöse-ID (${other})`);
  ok(scoreOf(await fresh(code), pa.uid) === 700, 'Timeout + Neuverbindung: Punkte einfach (700)');
  h2.close(); pa.close();
}
// ---------- 4. zwei Host-Verbindungen gleichzeitig ----------
{
  const { code, hostKey, host, pa } = await room();
  const h2 = client(code, hostKey); await h2.opened;
  await ask(host, 1); await pa.send('set', `guesses/${pa.uid}`, { n: 1, lon: 2.3, lat: 48.8 });
  const rs = await Promise.all([reveal(host, pa.uid, 0, 600, { rn: 1, rid: 'h1' }), reveal(h2, pa.uid, 0, 600, { rn: 1, rid: 'h2' })]);
  ok(rs.filter(r => r === 'ok').length === 1 && rs.filter(r => r === 'dup:resolved').length === 1, `zwei Hosts: genau einer löst auf (${rs.join(', ')})`);
  ok(scoreOf(await fresh(code), pa.uid) === 600, 'zwei Hosts: Punkte einfach (600)');
  ok(host.doc?.phase === 'rev' && h2.doc?.phase === 'rev', 'beide Host-Verbindungen stehen auf „rev“');
  host.close(); h2.close(); pa.close();
}
// ---------- 5. verspätete Nachricht ----------
{
  const { code, host, pa } = await room();
  await ask(host, 1); await pa.send('set', `guesses/${pa.uid}`, { n: 1, lon: 2.3, lat: 48.8 });
  ok(await reveal(host, pa.uid, 0, 500, { rn: 1, rid: 'v1' }) === 'ok', 'Runde 1 aufgelöst (500)');
  ok(await ask(host, 2) === 'ok', 'Runde 2 gestellt');
  const late = await reveal(host, pa.uid, 0, 500, { rn: 1, rid: 'v1-alt' });
  ok(late === 'dup:stale', `verspätetes Auflösen von Runde 1 in Runde 2 nicht angewendet (${late})`);
  let d = await fresh(code);
  ok(d.phase === 'q' && d.n === 2 && scoreOf(d, pa.uid) === 500, 'Raum bleibt in Runde 2, Punkte 500');
  const reopen = await ask(host, 1);
  ok(reopen === 'dup:stale', `alte Frage öffnet die aufgelöste Runde 1 nicht wieder (${reopen})`);
  await pa.send('set', `guesses/${pa.uid}`, { n: 2, lon: 2.3, lat: 48.8 });
  ok(await reveal(host, pa.uid, 500, 400, { rn: 2, rid: 'v2' }) === 'ok', 'Runde 2 normal aufgelöst');
  ok(await ask(host, 2) === 'dup:stale', 'aufgelöste Runde 2 lässt sich nicht neu stellen');
  ok(await reveal(host, pa.uid, 500, 400, { rn: 2, rid: 'v2b' }) === 'dup:resolved', 'zweites Auflösen von Runde 2 abgefangen');
  d = await fresh(code);
  ok(scoreOf(d, pa.uid) === 900, `Endstand einfach: 500 + 400 = ${scoreOf(d, pa.uid)}`);
  // neue Partie über die Lobby: Runde 1 wieder frei
  ok(await host.send('upd', '', { n: 0, phase: 'lobby', q: null, ans: null, guesses: null, res: null, [`players/${pa.uid}/score`]: null }) === 'ok', 'neue Partie (Lobby)');
  ok(await ask(host, 1) === 'ok', 'neue Partie: Runde 1 wieder stellbar');
  ok(await reveal(host, pa.uid, 0, 300, { rn: 1, rid: 'n1' }) === 'ok' && scoreOf(await fresh(code), pa.uid) === 300, 'neue Partie: Runde 1 normal aufgelöst (300)');
  host.close(); pa.close();
}
// ---------- 6. Duell: Schaden nur einmal ----------
{
  const { code, host, pa } = await room();
  const pb = client(code, key()); await pb.opened; await pb.send('set', `players/${pb.uid}`, { name: 'Max', on: true });
  await host.send('upd', '', { n: 0, phase: 'lobby', 'cfg/game': 'duel', [`players/${pa.uid}/score`]: 5000, [`players/${pb.uid}/score`]: 5000 });
  await ask(host, 1);
  const hit = extra => host.send('upd', '', { phase: 'rev', ans: { lon: 0, lat: 0, t: 'X' }, [`res/${pa.uid}`]: { pts: 900 }, [`res/${pb.uid}`]: { pts: 400 }, [`players/${pb.uid}/score`]: 4500 }, extra);
  const rs = await Promise.all([hit({ rn: 1, rid: 'd1' }), hit({ rn: 1, rid: 'd1' }), hit({})]);
  ok(rs.filter(r => r === 'ok').length === 1, `Duell: ein Treffer angewendet (${rs.join(', ')})`);
  ok(scoreOf(await fresh(code), pb.uid) === 4500, 'Duell: Schaden einmal (5000 → 4500)');
  host.close(); pa.close(); pb.close();
}
// ---------- 7. Mitspieler können nicht stören ----------
{
  const { host, pa } = await room();
  await ask(host, 1);
  ok(await pa.send('upd', '', { phase: 'rev' }, { rn: 1, rid: 'x' }) === 'denied', 'Mitspielerin kann nicht auflösen (wie bisher: denied)');
  host.close(); pa.close();
}
console.log(failed ? `\n${failed} FEHLER` : '\nAlles gut.');
process.exit(failed ? 1 : 0);
