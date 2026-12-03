// Zwischenspeicher fürs Öffnen als App (schneller Start, öffnet auch ohne Netz).
// Regeln, damit nach einem Update nie eine alte Version hängen bleibt:
// - Seiten (index.html): immer zuerst frisch aus dem Netz, der Speicher nur, wenn kein Netz da ist
// - Dateien mit ?v= und Schriften: sofort aus dem Speicher, im Hintergrund trotzdem nachgeladen
//   (wurde beim Update einmal vergessen, ?v= zu erhöhen, ist spätestens beim nächsten Öffnen alles aktuell)
// - alles andere: zuerst Netz, Speicher nur als Ersatz ohne Netz
// Fremde Server (Spotify, Firebase, Deezer, …) und Dateien anderer Spiele bleiben unberührt.
// Alle Spiele liegen auf derselben Adresse (ku3rb1s.github.io) – darum trägt jeder Speicher das Kürzel des Spiels.
const PREFIX = '__PREFIX__-', CACHE = PREFIX + '1';   // __PREFIX__ setzt scripts/share.js je Spiel ein
const SCOPE = new URL(self.registration.scope).pathname;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
  // Tagesdateien (data/daily/JJJJ-MM-TT.json) älter als 30 Tage weg – sonst wächst der Speicher jeden Tag um eine Datei
  try {
    const c = await caches.open(CACHE), old = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    for (const req of await c.keys()) { const d = /\/data\/daily\/(\d{4}-\d{2}-\d{2})\.json/.exec(req.url)?.[1]; if (d && d < old) await c.delete(req); }
  } catch {}
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(SCOPE) || r.headers.has('range')) return;
  if (r.mode === 'navigate') e.respondWith(page(r, u));
  else if (u.searchParams.has('v') || u.pathname.endsWith('.woff2')) e.respondWith(fixed(e, r, u));
  else e.respondWith(fresh(r));
});

const keep = res => res.ok && res.type === 'basic';

// Seite: Netz zuerst; gespeichert ohne ?… (Lobby-Code, Spotify-Anmeldung usw. gehören nicht in den Speicher)
async function page(r, u) {
  const key = u.origin + u.pathname;
  try {
    // no-cache: beim Server nachfragen statt den Browser-Speicher zu nehmen – GitHub Pages erlaubt sonst 10 Minuten lang
    // die alte Seite (max-age=600). Unverändert → kurze 304-Antwort. (Navigations-Anfragen lassen sich nicht mit Optionen
    // kopieren, darum über die Adresse.)
    const res = await fetch(u.href, { cache: 'no-cache', credentials: 'same-origin' });
    if (res.redirected) {
      if (new URL(res.url).origin !== location.origin) return umzugSeite(res.url);   // Spiel ist auf eine andere Domain umgezogen
      return Response.redirect(res.url, 302);               // z. B. /jukebox → /jukebox/ (Seitenaufrufe dürfen keine umgeleitete Antwort bekommen)
    }
    if (keep(res)) { const c = res.clone(); caches.open(CACHE).then(ca => ca.put(key, c)).catch(() => {}); }
    return res;
  } catch (err) {
    const hit = await caches.match(key) || await caches.match(u.origin + SCOPE);
    if (hit) return hit;
    throw err;
  }
}

// Umzug auf eine neue Domain (ku3rb1s.github.io → jukeboxquiz.de): GitHub leitet die alte Adresse um. Statt einfach
// weiterzuleiten, liefert der Service Worker eine kleine Seite auf der ALTEN Adresse aus. Die liest den alten Browser-Speicher
// und gibt ihn einmalig im #umzug=… an die neue Adresse mit (dort übernimmt ihn js/umzug.js). Danach nur noch weiterleiten.
// Größenbremse: höchstens ca. 1,5 MB Adresse (große Einträge zuerst weglassen) – so lang darf eine Adresse in allen Browsern sein.
function umzugSeite(target) {
  const js = `(async () => {
  const T = ${JSON.stringify(target)};
  let go = T + location.hash;
  try {
    if (!localStorage.getItem('jb.umzug') && localStorage.length) {
      const all = [];
      for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); all.push([k, localStorage.getItem(k)]); }
      all.sort((a, b) => a[1].length - b[1].length);
      const d = {}; let n = 0;
      for (const [k, v] of all) { if (n + v.length > 3e6) break; d[k] = v; n += v.length + k.length; }
      let b = new TextEncoder().encode(JSON.stringify(d)), z = 'u';
      if (self.CompressionStream && self.DecompressionStream) {
        b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); z = 'z';
      }
      let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      const enc = btoa(s).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
      if (enc.length < 1.5e6) {
        go = T + '#umzug=' + z + enc + (location.hash ? '&h=' + encodeURIComponent(location.hash.slice(1)) : '');
        localStorage.setItem('jb.umzug', String(Date.now()));
      }
    }
  } catch {}
  location.replace(go);
})();`;
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Jukebox</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b12;color:#fff;font:600 1.1rem system-ui,sans-serif}a{color:#1ed760}</style>
<body><a href="${target.replace(/"/g, '&quot;')}">🎵 jukeboxquiz.de</a><script>${js}</script></body>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// Dateien mit Version: aus dem Speicher und im Hintergrund auffrischen; ältere Versionen derselben Datei fliegen raus
async function fixed(e, r, u) {
  const hit = await caches.match(r);
  const net = fetch(r).then(res => {
    if (keep(res)) {
      const c = res.clone();
      e.waitUntil(caches.open(CACHE).then(async ca => {
        for (const old of await ca.keys()) { const o = new URL(old.url); if (o.pathname === u.pathname && o.search !== u.search) await ca.delete(old); }
        await ca.put(r, c);
      }).catch(() => {}));
    }
    return res;
  });
  if (!hit) return net.catch(async err => await caches.match(r, { ignoreSearch: true }) || Promise.reject(err));   // ohne Netz: notfalls eine andere Version
  e.waitUntil(net.catch(() => {}));
  return hit;
}

// Übrige Dateien: Netz zuerst, Speicher nur ohne Netz
async function fresh(r) {
  try {
    const res = await fetch(r, { cache: 'no-cache' });                       // wie oben: nicht 10 Minuten alt
    if (keep(res)) { const c = res.clone(); caches.open(CACHE).then(ca => ca.put(r, c)).catch(() => {}); }
    return res;
  } catch (err) {
    const hit = await caches.match(r);
    if (hit) return hit;
    throw err;
  }
}
