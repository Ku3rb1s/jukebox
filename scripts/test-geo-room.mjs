// Geo-Party-Raum durchspielen: Host, zwei Mitspieler und Fernseher über WebSocket gegen den LOKALEN Worker
// (Rechte, geheime Antwort, verdeckte Tipps, Zeitlimit, Runden, Schließen, Angriffe, Bremse).
// Vorher im Ordner worker: npx wrangler dev --port 8798 --local   Dann: node scripts/test-geo-room.mjs
const B = process.env.GEO_API || 'http://127.0.0.1:8798', W = B.replace(/^http/, 'ws'), ORIGIN = 'http://localhost:8898';
let failed = 0, mid = 0;
const ok = (c, msg) => { if (!c) failed++; console.log((c ? '✓ ' : '✗ ') + msg); };
const key = () => 'k' + crypto.randomUUID().replace(/-/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function client(code, k) {
  const ws = new WebSocket(`${W}/geo/ws/${code}`, { headers: { Origin: ORIGIN } });
  const waits = new Map(), docs = [], pushes = [], errs = []; let hi = null, ready, closed = null;
  const opened = new Promise(r => ready = r);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', key: k, t0: Date.now() }));
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'hi') hi = m;
    if (m.t === 'doc') { docs.push(m.v); ready(); }
    if (m.t === 'w') pushes.push(m.u);
    if (m.t === 'err') errs.push(m.e);
    if ((m.t === 'ok' || m.t === 'no') && waits.has(m.id)) { waits.get(m.id)(m.t === 'ok' ? 'ok' : m.e); waits.delete(m.id); }
  };
  ws.onclose = e => { closed = e.code; };
  const send = (t, p, v) => new Promise(r => { const id = ++mid; waits.set(id, r); ws.send(JSON.stringify({ t, p, v, id })); setTimeout(() => { if (waits.has(id)) { waits.delete(id); r('timeout'); } }, 4000); });
  return { ws, opened, send, pushes, docs, errs, get hi() { return hi; }, get uid() { return hi?.uid; }, get closed() { return closed; }, close: () => ws.close() };
}
const flat = c => c.pushes.flat();
const seenAt = (c, path) => flat(c).filter(([p]) => p === path).map(([, v]) => v);
/** irgendwo im empfangenen Text Koordinaten des Tipps? */
const leaks = (c, lon) => JSON.stringify([c.docs, c.pushes]).includes(String(lon));

// ---------- Raum anlegen ----------
const hostKey = key();
const r = await fetch(B + '/geo/room', { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: ORIGIN }, body: JSON.stringify({ key: hostKey }) });
const { code } = await r.json();
ok(r.ok && /^[A-Z0-9]{4}$/.test(code || ''), 'Raum angelegt: ' + code);
ok(r.headers.get('access-control-allow-origin') === ORIGIN, 'CORS erlaubt das lokale Geo-Spiel (8898)');
const r2 = await fetch(B + '/geo/room', { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: ORIGIN }, body: JSON.stringify({ key: key(), code }) });
ok(r2.status === 409, 'fremdes Gerät kann denselben Code nicht übernehmen');
const bad = new WebSocket(`${W}/geo/ws/${code}`, { headers: { Origin: 'https://boese.example' } });
ok(await new Promise(res => { bad.onopen = () => res(false); bad.onerror = () => res(true); bad.onclose = () => res(true); }), 'fremde Website wird abgewiesen');

const host = client(code, hostKey); await host.opened;
ok(host.hi.host === true && host.docs[0]?.phase === 'lobby', 'Host verbunden, Raum in der Lobby');
const pa = client(code, key()), pb = client(code, key()), tv = client(code, null);
await Promise.all([pa.opened, pb.opened, tv.opened]);
ok(pa.hi.host === false && tv.hi.uid === null, 'Mitspieler und Fernseher (ohne Schlüssel) verbunden');

// ---------- Beitreten und Rechte ----------
ok(await pa.send('set', `players/${pa.uid}`, { name: 'Lisa', on: true, joined: { '.sv': 'timestamp' } }) === 'ok', 'Lisa tritt bei');
ok(await pb.send('set', `players/${pb.uid}`, { name: 'Max', on: true }) === 'ok', 'Max tritt bei');
ok(await pa.send('od', `players/${pa.uid}/on`, false) === 'ok', 'Lisa: „beim Trennen offline“ gesetzt');
ok(await pa.send('od', `guesses/${pa.uid}`, { n: 1, lon: 1, lat: 1 }) === 'denied', '„beim Trennen“ für Tipps abgelehnt');
ok(await pa.send('set', `players/${pa.uid}/score`, 9999) === 'denied', 'Lisa darf sich keine Punkte geben');
ok(await pa.send('set', `players/${pb.uid}/name`, 'Doof') === 'denied', 'Lisa darf Max nicht umbenennen');
ok(await pa.send('set', `players/${pa.uid}/look`, '14.17.rings.DE.wave.1') === 'ok', 'Lisa setzt ihr Aussehen (look)');
ok(await pa.send('set', `players/${pa.uid}/look`, '<b>x</b>') === 'invalid', 'look mit fremden Zeichen abgelehnt');
ok(await pa.send('set', `players/${pa.uid}/look`, 'x'.repeat(61)) === 'invalid', 'zu langes look abgelehnt');
ok(await pa.send('set', `players/${pb.uid}/look`, '1.0.plain.-.plain.0') === 'denied', 'Lisa darf Max’ Aussehen nicht ändern');
ok(await pa.send('set', `players/${pa.uid}/v`, 2) === 'ok', 'Lisa meldet ihren App-Stand (v = 2)');
ok(await pa.send('set', `players/${pa.uid}/v`, 0) === 'invalid', 'v = 0 abgelehnt');
ok(await pa.send('set', `players/${pa.uid}/v`, 'neu') === 'invalid', 'v als Text abgelehnt');
ok(await pa.send('set', `players/${pb.uid}/v`, 2) === 'denied', 'Lisa darf Max’ App-Stand nicht setzen');
ok(await pa.send('set', 'phase', 'q') === 'denied', 'Mitspielerin darf die Runde nicht starten');
ok(await tv.send('set', 'players/x', { name: 'TV' }) === 'denied', 'Fernseher darf nichts schreiben');
ok(await pa.send('set', `guesses/${pa.uid}`, { n: 0, lon: 1, lat: 1 }) === 'closed', 'vor der ersten Frage kein Tipp');

// ---------- Runde 1: Frage ohne Antwort ----------
ok(await host.send('upd', '', { phase: 'q', n: 1, q: { k: 'pin', t: 'Wien', lon: 16.37, lat: 48.21 } }) === 'invalid', 'Frage mit Koordinaten abgelehnt (Antwort gehört nicht in die Frage)');
ok(await host.send('upd', '', { phase: 'q', n: 1, q: { k: 'pin', t: 'Wien', h: 'Österreich' }, ans: { lon: 16.37, lat: 48.21 } }) === 'invalid', 'Antwort vor der Auflösung abgelehnt');
ok(await host.send('upd', '', { phase: 'q', n: 1, q: { k: 'pin', t: 'Wien', h: 'Österreich' } }) === 'ok', 'Host stellt Frage 1 (ohne Antwort)');
await sleep(150);
ok(!JSON.stringify([pa.pushes, tv.pushes]).includes('16.37'), 'Antwort ist bei niemandem angekommen');

const LISA = 16.123456, MAX = 2.345678;
ok(await pa.send('set', `guesses/${pa.uid}`, { n: 1, lon: LISA, lat: 48.1, at: { '.sv': 'timestamp' } }) === 'ok', 'Lisa tippt');
ok(await pa.send('set', `guesses/${pa.uid}`, { n: 1, lon: 10, lat: 50 }) === 'done', 'Lisa kann ihren Tipp nicht mehr ändern');
ok(await pb.send('set', `guesses/${pa.uid}`, { n: 1, lon: 0, lat: 0 }) === 'denied', 'Max darf nicht für Lisa tippen');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 7, lon: 0, lat: 0 }) === 'invalid', 'Tipp für falsche Runde abgelehnt');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 1, lon: 200, lat: 0 }) === 'invalid', 'Tipp außerhalb der Welt abgelehnt');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 1, lon: 0, lat: 0, c: 6 }) === 'invalid', 'Detektiv: mehr als 5 Hinweise abgelehnt');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 1, lon: 0, lat: 0, c: 1.5 }) === 'invalid', 'Detektiv: Hinweiszahl muss ganz sein');
const outsider = client(code, key()); await outsider.opened;
ok(await outsider.send('set', `guesses/${outsider.uid}`, { n: 1, lon: 1, lat: 1 }) === 'denied', 'ohne Beitritt kein Tipp');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 1, lon: MAX, lat: 48.8, c: 3 }) === 'ok', 'Max tippt (mit Detektiv-Hinweiszahl)');
await sleep(150);

// Wer sieht was vor der Auflösung?
ok(seenAt(host, `guesses/${pa.uid}`).some(g => g?.lon === LISA), 'Host sieht Lisas Tipp');
ok(seenAt(pb, `guesses/${pa.uid}`).every(g => g === true) && seenAt(pb, `guesses/${pa.uid}`).length > 0, 'Max sieht nur, DASS Lisa getippt hat');
ok(!leaks(pb, LISA), 'Lisas Koordinaten kommen bei Max nicht an');
ok(seenAt(tv, `guesses/${pb.uid}`).every(g => g === true) && !leaks(tv, LISA) && !leaks(tv, MAX), 'Fernseher sieht keine Tipps, nur dass getippt wurde');
ok(seenAt(pa, `guesses/${pa.uid}`).some(g => g?.lon === LISA), 'Lisa bekommt ihren eigenen Tipp zurück');
const late = client(code, null); await late.opened;
ok(late.docs[0].guesses?.[pa.uid] === true && !leaks(late, LISA), 'wer neu dazukommt, bekommt den Stand ebenfalls verdeckt');

// ---------- Zeit um ----------
const pc = client(code, key()); await pc.opened;
ok(await pc.send('set', `players/${pc.uid}`, { name: 'Zu spät' }) === 'ok', 'dritte Mitspielerin tritt bei');
ok(await host.send('set', 'q/until', Date.now() - 5000) === 'ok', 'Host beendet die Zeit');
ok(await pc.send('set', `guesses/${pc.uid}`, { n: 1, lon: 1, lat: 1 }) === 'late', 'Tipp nach Ablauf abgelehnt');

// ---------- Auflösung ----------
ok(await host.send('upd', '', {
  phase: 'rev', ans: { lon: 16.37, lat: 48.21, t: 'Wien' },
  [`res/${pa.uid}`]: { pts: 990, km: 18 }, [`res/${pb.uid}`]: { pts: 0, km: 1034 },
  [`players/${pa.uid}/score`]: 990, [`players/${pb.uid}/score`]: 0,
}) === 'ok', 'Host löst auf (Antwort, Ergebnisse, Punkte in einem Schritt)');
await sleep(150);
ok(seenAt(pb, `guesses`).some(g => g?.[pa.uid]?.lon === LISA), 'nach der Auflösung sieht Max Lisas Tipp');
ok(seenAt(tv, `guesses`).some(g => g?.[pb.uid]?.lon === MAX) && seenAt(tv, 'ans').some(a => a?.lon === 16.37), 'Fernseher sieht Antwort und alle Tipps');
ok(await pc.send('set', `guesses/${pc.uid}`, { n: 1, lon: 16.37, lat: 48.21 }) === 'closed', 'nach der Auflösung kein Tipp mehr');

// ---------- Runde 2: Zeichnen ----------
ok(await host.send('upd', '', { n: 2, phase: 'q', q: { k: 'draw', t: 'Irland', id: 'IRL' }, ans: null, res: null }) === 'invalid', 'neue Runde ohne Löschen der alten Tipps abgelehnt');
ok(await host.send('upd', '', { n: 2, phase: 'q', q: { k: 'draw', t: 'Irland', id: 'IRL' }, ans: null, res: null, guesses: null }) === 'ok', 'Host startet Runde 2 (Zeichnen)');
await sleep(100);
ok(seenAt(pb, 'guesses').at(-1) === null && seenAt(pb, 'ans').at(-1) === null, 'alte Tipps und Antwort sind bei allen weg');
const drawing = Array.from({ length: 120 }, (_, i) => Math.round(150 + 100 * Math.cos(i / 9.5) + (i % 2) * 7));
ok(await pa.send('set', `guesses/${pa.uid}`, { n: 2, d: drawing }) === 'ok', 'Lisa gibt Zeichnung ab');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 2, d: Array(1000).fill(1) }) === 'invalid', 'zu große Zeichnung abgelehnt');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 2, d: [1, 2, 3], lon: 1, lat: 1 }) === 'invalid', 'Zeichnung mit Koordinaten gemischt abgelehnt');
await sleep(100);
ok(seenAt(pb, `guesses/${pa.uid}`).at(-1) === true, 'Max sieht Lisas Zeichnung nicht vor der Auflösung');
ok(seenAt(host, `guesses/${pa.uid}`).at(-1)?.d?.length === 120, 'Host bekommt Lisas Zeichnung');

// ---------- Runde 3: Geo-Pictionary (ergänzt 13.12.2026) ----------
const PQ = { k: 'pict', t: 'Geo-Pictionary', by: pa.uid, o1: 'DEU', o2: 'AUT', o3: 'CHE', o4: 'POL', until: Date.now() + 30_000, s: 30 };
ok(await host.send('upd', '', { n: 3, phase: 'q', q: { ...PQ, o4: 'DEU' }, guesses: null }) === 'invalid', 'Pictionary: doppelte Antwort abgelehnt');
ok(await host.send('upd', '', { n: 3, phase: 'q', q: { ...PQ, o2: 'Österreich' }, guesses: null }) === 'invalid', 'Pictionary: Antwort muss ISO3 sein');
ok(await pb.send('set', `players/${pb.uid}/sk`, { n: 2, d: [1, 2] }) === 'invalid', 'Skizze ohne Pictionary-Frage abgelehnt');
ok(await host.send('upd', '', { n: 3, phase: 'q', q: PQ, guesses: null, ans: null, res: null }) === 'ok', 'Host stellt Pictionary-Frage (Lisa zeichnet)');
ok(await pa.send('set', `guesses/${pa.uid}`, { n: 3, o: 2 }) === 'ok', 'Lisa wählt verdeckt ihr Land (Österreich)');
ok(await pa.send('set', `players/${pa.uid}/sk`, { n: 3, d: [10, 20, 30, 40] }) === 'ok', 'Lisa schickt ihre Skizze');
ok(await pa.send('set', `players/${pa.uid}/sk`, { n: 3, d: [10, 20, 30, 40, 50, 60] }) === 'ok', 'Lisa schickt die gewachsene Skizze');
ok(await pb.send('set', `players/${pb.uid}/sk`, { n: 3, d: [1, 2] }) === 'invalid', 'Max (nicht Zeichner) darf keine Skizze schreiben');
ok(await pa.send('set', `players/${pa.uid}/sk`, { n: 3, d: Array(900).fill(1) }) === 'invalid', 'zu große Skizze abgelehnt');
ok(await pa.send('set', `players/${pa.uid}/sk`, { n: 2, d: [1, 2] }) === 'invalid', 'Skizze für falsche Runde abgelehnt');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 3, lon: 1, lat: 1 }) === 'invalid', 'Pictionary: Ort statt Auswahl abgelehnt');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 3, o: 5 }) === 'invalid', 'Pictionary: Auswahl 5 abgelehnt');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 3, o: 2, lon: 1, lat: 1 }) === 'invalid', 'Pictionary: Auswahl mit Koordinaten gemischt abgelehnt');
ok(await pb.send('set', `guesses/${pb.uid}`, { n: 3, o: 2, at: { '.sv': 'timestamp' } }) === 'ok', 'Max rät Österreich');
await sleep(150);
ok(seenAt(pb, `players/${pa.uid}`).some(p => p?.sk?.d?.length === 6) || seenAt(pb, `players/${pa.uid}/sk`).some(x => x?.d?.length === 6), 'Max sieht Lisas Skizze live');
ok(seenAt(tv, `players/${pa.uid}`).some(p => p?.sk) || seenAt(tv, `players/${pa.uid}/sk`).length > 0, 'Fernseher sieht die Skizze live');
ok(seenAt(pb, `guesses/${pa.uid}`).at(-1) === true, 'Max sieht Lisas Wahl (die Lösung) nicht');
ok(seenAt(host, `guesses/${pa.uid}`).some(g => g?.o === 2), 'Host kennt Lisas Wahl');
ok(await host.send('upd', '', { phase: 'rev', ans: { id: 'AUT', t: 'Österreich' }, [`res/${pb.uid}`]: { pts: 940 } }) === 'ok', 'Host löst Pictionary auf (Skizze bleibt stehen)');
ok(await pa.send('set', `players/${pa.uid}/sk`, { n: 3, d: [1, 2] }) === 'closed', 'nach der Auflösung keine Skizze mehr');
ok(await host.send('upd', '', { n: 4, phase: 'q', q: { k: 'pin', t: 'Rom' }, guesses: null, ans: null, res: null }) === 'invalid', 'neue Runde ohne Löschen der Skizze abgelehnt');
ok(await host.send('upd', '', { n: 4, phase: 'q', q: { k: 'pin', t: 'Rom' }, guesses: null, ans: null, res: null, [`players/${pa.uid}/sk`]: null }) === 'ok', 'neue Runde mit gelöschter Skizze');

// ---------- Schließen, Verlassen, Angriffe ----------
ok(await host.send('set', 'lock', true) === 'ok', 'Host schließt den Raum');
const pd = client(code, key()); await pd.opened;
ok(await pd.send('set', `players/${pd.uid}`, { name: 'Fremd' }) === 'locked', 'geschlossener Raum: Neue werden abgewiesen');
ok(await pa.send('set', '__proto__/lock', true) === 'bad', 'Angriff über __proto__ abgelehnt');
ok(await pa.send('set', `players/${pa.uid}/name`, 'x'.repeat(30)) === 'invalid', 'zu langer Name abgelehnt');
ok(await pa.send('set', `players/${pa.uid}`, null) === 'ok', 'Lisa verlässt den Raum (trotz Punkten)');
ok(await host.send('set', `players/${pb.uid}`, null) === 'ok', 'Host entfernt Max');

// ---------- Bremse gegen Nachrichten-Flut ----------
// ---------- Flaggen-Quiz und Länder-Größen (24.12.2026) ----------
{
  const k = key(), made = await (await fetch(B + '/geo/room', { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: ORIGIN }, body: JSON.stringify({ key: k }) })).json();
  const h = client(made.code, k), a = client(made.code, key()), b = client(made.code, key());
  await Promise.all([h.opened, a.opened, b.opened]);
  await a.send('set', `players/${a.uid}`, { name: 'Lisa', on: true }); await b.send('set', `players/${b.uid}`, { name: 'Max', on: true });
  const ask = (n, q) => h.send('upd', '', { phase: 'q', n, q, ans: null, guesses: null, res: null });
  const rev = (n, id) => h.send('upd', '', { phase: 'rev', ans: { id, t: 'x' }, [`res/${a.uid}`]: { pts: 875 } });
  const F = { k: 'quiz', ty: 'flagquiz', m: 'flag', t: 'Flaggen-Quiz', id: 'SEN', o1: 'MLI', o2: 'SEN', o3: 'GIN', o4: 'CMR', t0: Date.now(), until: Date.now() + 15_000, s: 15 };
  const S = { k: 'quiz', ty: 'sizes', m: 'bigger', t: 'Länder-Größen', id: 'DZA-FRA', o1: 'DZA', o2: 'FRA', t0: Date.now(), until: Date.now() + 15_000, s: 15 };
  for (const [q, why] of [[{ ...F, o4: 'SEN' }, 'doppelte Antwort'], [{ ...F, o4: null }, 'nur drei Antworten'], [{ ...F, o1: 'mali' }, 'falsches Länderkürzel'],
    [{ ...F, ty: 'toString' }, 'unbekannte Art'], [{ ...F, m: 'stretch' }, 'Art passt nicht'], [{ ...F, lon: 1, lat: 1 }, 'Koordinaten'], [{ ...S, o3: 'ESP' }, 'drittes Land']])
    ok(await ask(1, q) === 'invalid', 'Quiz-Frage abgelehnt: ' + why);
  ok(await a.send('upd', '', { phase: 'q', n: 1, q: F }) === 'denied', 'Mitspielerin darf keine Quiz-Frage stellen');
  ok(await ask(1, F) === 'ok', 'Flaggen-Frage gestellt');
  for (const g of [{ n: 1, o: 0 }, { n: 1, o: 5 }, { n: 1, o: 1.5 }, { n: 1, f: 1 }, { n: 1, lon: 1, lat: 1 }, { n: 1, o: 2, c: 3 }, { n: 1, d: [1, 1, 2, 2, 3, 3] }, { n: 2, o: 2 }])
    ok(await a.send('set', `guesses/${a.uid}`, g) === 'invalid', 'Quiz-Tipp abgelehnt: ' + JSON.stringify(g));
  ok(await a.send('set', `guesses/${a.uid}`, { n: 1, o: 2, at: { '.sv': 'timestamp' } }) === 'ok', 'Lisa wählt Antwort 2');
  ok(await a.send('set', `guesses/${a.uid}`, { n: 1, o: 1 }) === 'done', 'zweite Antwort abgelehnt');
  ok(await b.send('set', `guesses/${b.uid}`, { n: 1, o: 1, c: 1 }) === 'ok', 'Max antwortet ohne Zeitdruck');
  await sleep(100);
  ok(seenAt(b, `guesses/${a.uid}`).every(v => v === true) && seenAt(h, `guesses/${a.uid}`).some(v => v?.o === 2), 'Antwort sieht vorher nur der Host');
  ok(await rev(1, 'SEN') === 'ok', 'Flaggen-Frage aufgelöst'); await sleep(100);
  ok(seenAt(b, 'guesses').some(v => v?.[a.uid]?.o === 2), 'nach der Auflösung sehen alle die Antworten');
  ok(await ask(2, S) === 'ok', 'Größen-Frage gestellt');
  ok(await a.send('set', `guesses/${a.uid}`, { n: 2, o: 3 }) === 'invalid', 'drittes Land gibt es nicht');
  ok(await a.send('set', `guesses/${a.uid}`, { n: 2, o: 1 }) === 'ok', 'Lisa wählt das größere Land');
  await rev(2, 'DZA');
  ok(await ask(3, { ...S, m: 'stretch' }) === 'ok', 'Aufziehen gestellt');
  for (const f of [0, -1, 1001, 'x', null]) ok(await a.send('set', `guesses/${a.uid}`, { n: 3, f }) === 'invalid', 'Größe abgelehnt: ' + f);
  ok(await a.send('set', `guesses/${a.uid}`, { n: 3, o: 1 }) === 'invalid', 'Auswahl bei Aufziehen abgelehnt');
  ok(await a.send('set', `guesses/${a.uid}`, { n: 3, f: 1.24, at: { '.sv': 'timestamp' } }) === 'ok', 'Lisa zieht auf');
  await rev(3, 'DZA');
  ok(await h.send('upd', '', { phase: 'q', n: 4, q: { k: 'pin', t: 'Wien' }, ans: null, guesses: null, res: null }) === 'ok', 'danach wieder eine normale Frage');
  ok(await a.send('set', `guesses/${a.uid}`, { n: 4, lon: 16, lat: 48, f: 1 }) === 'invalid', 'Größe an einer normalen Frage abgelehnt');
  ok(await a.send('set', `guesses/${a.uid}`, { n: 4, lon: 16, lat: 48 }) === 'ok', 'normaler Tipp geht wie bisher');
  await h.send('set', '', null); for (const c of [h, a, b]) c.close();
}

const spam = client(code, key()); await spam.opened;
for (let i = 0; i < 60; i++) spam.ws.send(JSON.stringify({ t: 'set', p: 'phase', v: 'q', id: 10_000 + i }));
await sleep(400);
ok(spam.errs.includes('slow') && spam.closed === 4429, 'Nachrichten-Flut: Verbindung wird geschlossen');

// ---------- Raum beenden ----------
ok(await host.send('set', '', null) === 'ok', 'Host beendet den Raum');
await sleep(200);
ok(tv.closed === 4404, 'Fernseher wird getrennt');
const gone = client(code, null); await gone.opened;
ok(gone.docs[0] === null, 'beendeter Raum ist weg');

for (const c of [host, pa, pb, pc, pd, tv, late, outsider, gone]) c.close();
console.log(failed ? `\n${failed} Prüfung(en) fehlgeschlagen` : '\nAlles in Ordnung');
process.exit(failed ? 1 : 0);
