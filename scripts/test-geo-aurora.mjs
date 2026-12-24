// Prüft /geo/aurora ohne Netz: node scripts/test-geo-aurora.mjs   (mit --echt einmal gegen NOAA)
import assert from 'node:assert';
import { geoAurora } from '../worker/geo-aurora.js';
const req = (method = 'GET') => new Request('https://x/geo/aurora', { method, headers: { 'CF-Connecting-IP': '203.0.113.9', 'X-Spieler': 'geheim' } });
const good = '{"Observation Time":"x","coordinates":[[0,-90,2]]}', T = 1e12, MIN = 60e3;
let calls = [], answer;
const get = async (u, o) => { calls.push([u, o]); return answer(); };
assert.equal((await geoAurora(req('POST'), get, T)).status, 405);
answer = () => new Response('kaputt', { status: 500 }); assert.equal((await geoAurora(req(), get, T)).status, 502, 'noch nichts da');
answer = () => new Response('<html>'); assert.equal((await geoAurora(req(), get, T)).status, 502, 'falsches Format');
answer = () => new Response(good); calls = [];
for (let i = 0; i < 3; i++) assert.equal(await (await geoAurora(req(), get, T + i * MIN)).text(), good);
assert.equal(calls.length, 1, 'drei Anfragen, ein Abruf');
assert.ok(calls[0][0].startsWith('https://services.swpc.noaa.gov/')); assert.ok(!/203\.0\.113|geheim/.test(JSON.stringify(calls[0])), 'nichts vom Spieler geht mit');
answer = () => { throw new Error('offline') };
assert.equal((await geoAurora(req(), get, T + 60 * MIN)).status, 200, 'NOAA weg: die letzte'); assert.equal(calls.length, 2);
assert.equal((await geoAurora(req(), get, T + 7 * 60 * MIN)).status, 502, 'zu alt');
if (process.argv.includes('--echt')) { const r = await geoAurora(req(), fetch, T + 9e9), t = await r.text(), j = JSON.parse(t); assert.ok(j.coordinates.length > 60000); console.log('NOAA', r.status, t.length, j['Forecast Time']); }
console.log('ok');
