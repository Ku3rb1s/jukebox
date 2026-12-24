// Jukebox – Abgleich der Spielstände zwischen Geräten (Cloudflare Worker + D1)
//
// Datenschutz: Der Browser verschlüsselt alles mit dem persönlichen Code (AES-GCM), bevor es hierher kommt.
// Der Server bekommt nur eine Prüfsumme des Codes als Schlüssel (id) und einen unlesbaren Datenblock.
// Er kennt weder Code noch Name noch Punkte. Keine Logs, keine Cookies.
//
//   GET    /sync/<id>          → { rev, data }  (404, wenn es den Code nicht gibt)
//   PUT    /sync/<id>          ← { rev, data }  rev = Version, auf der die Änderung beruht; passt sie nicht → 409 mit dem aktuellen Stand
//                                               rev 0 = neuen Code anlegen (höchstens NEW_PER_DAY pro Anschluss und Tag, sonst 429)
//   DELETE /sync/<id>          → Eintrag löschen (auch die Einträge in der Bestenliste)
//   POST   /sync/<alt>/upgrade ← { to }        Umzug auf die langsame Prüfsumme (v2); alte bleibt 30 Tage als Weiterleitung
//   POST   /sync/<id>/move     ← { to, data }  „Code wechseln“: Stand unter der neuen Prüfsumme anlegen, alte löschen, Bestenliste mitnehmen.
//                                               Passkeys des alten Codes werden gelöscht (sie schließen nur den alten Code auf). Zählt nicht als neuer Code.
//
// Bestenliste der Tages-Challenges (freiwillig, nur mit Code). Öffentlich: Name, Emoji und Punkte sieht jeder.
// Alles per POST mit JSON, damit die id nicht in Adresszeilen landet. id = Prüfsumme des Codes wie oben (wird nie herausgegeben).
//   POST /lb/join   ← { id, name, emoji }   mitmachen bzw. Name ändern (nur mit gültigem Code, Name wird geprüft)
//   POST /lb/leave  ← { id }                austreten: Name und alle Punkte werden gelöscht
//   POST /lb/score  ← { id, scores: [{ game, day, score }] }   Tagesergebnisse; pro Spiel und Tag zählt das erste
//   POST /lb/high   ← { id, scores: [{ game, cat, score }] }      Highscores (Allzeit); nur höhere Werte werden übernommen
//   POST /lb/streak ← { id, scores: [{ game, score }] }            aktuelle Serie der Tages-Challenge
//   POST /lb/report ← { id?, pid, reason? }   reason: insult | inappropriate | spam | other         Namen melden (pid aus der Liste); ab LB_REPORTS Meldungen seit der letzten Namensänderung
//                                         wird der Name ausgeblendet (für alle außer dem Spieler selbst) – neuer Name = neue Chance
//   POST /lb/list   ← { id?, game, kind?, cat?, range? }  kind 'high' (cat) oder 'streak', sonst Tages-Challenge: range 'day' (heute) oder 'week' (seit Montag) → { joined, n, top, me }
//
// Passkeys (freiwillig, Website): ein Passkey schließt den Code auf, ohne dass der Server ihn sieht.
// Der Browser verschlüsselt den Code mit dem PRF-Geheimnis des Passkeys; hier liegen nur dieser Block und der öffentliche Schlüssel.
//   POST /pk/options  ← { id? }                    → { challenge }  (signiert, einmal verwendbar, 5 Minuten gültig, bei id an den Code gebunden)
// Bremsen: Herausforderungen und fehlgeschlagene Anmeldungen pro Anschluss und Tag (Tabelle limits).
//   POST /pk/register ← { id, challenge, cred, clientData, authData, publicKey, alg, wrapped?, label } → { pending }  Passkey zum Code anlegen
//   POST /pk/complete ← { id, challenge, cred, clientData, authData, signature, wrapped }  ausstehenden Passkey fertig verbinden
//   POST /pk/login    ← { challenge, cred, clientData, authData, signature } → { wrapped }  Anmeldung prüfen, verschlüsselten Code geben
//   POST /pk/list     ← { id }                     → { keys: [{ cred, label, created, used, pending }] }
//   POST /pk/delete   ← { id, cred }               Passkey entfernen
//
// Aufräumen (täglicher Zeitplan):
//   - Codes, die 6 Monate nicht benutzt wurden
//   - Codes, die nach dem Erstellen nie wieder abgeglichen wurden (rev 1), nach 14 Tagen
//   - die Zähler für neue Codes vom Vortag
//
// Begrenzung neuer Codes: gezählt wird pro Internetanschluss, aber ohne die IP-Adresse zu speichern – nur eine
// Prüfsumme aus IP + geheimem Schlüssel (SALT) + Datum. Sie wechselt täglich und wird am nächsten Tag gelöscht.

const ALLOWED = ['https://ku3rb1s.github.io', 'https://jukeboxquiz.de', 'https://www.jukeboxquiz.de', 'http://127.0.0.1:8890', 'http://127.0.0.1:8891', 'http://127.0.0.1:8892', 'http://127.0.0.1:8893', 'http://127.0.0.1:8894',
  'http://localhost:8890', 'http://localhost:8891', 'http://localhost:8892', 'http://localhost:8893', 'http://localhost:8894', 'http://127.0.0.1:8897', 'http://localhost:8897',
  'http://127.0.0.1:8888', 'http://localhost:8888'];
const MAX = 300_000;                         // höchstens ~300 KB pro Code (normal sind 10–50 KB)
const KEEP = 180 * 864e5;                    // 6 Monate ohne Benutzung → löschen
const KEEP_UNUSED = 14 * 864e5;              // nie wieder abgeglichen → nach 14 Tagen löschen
const NEW_PER_DAY = 3;                       // neue Codes pro Anschluss und Tag

const day = () => new Date().toISOString().slice(0, 10);

/* ---------- Bestenliste ---------- */
const LB_GAMES = {                           // gültige Punkte je Spiel (Plausibilität – mehr geht im Spiel nicht)
  'needle-drop': v => v >= 0 && v <= 3000 && v % 50 === 0,    // 5 Songs × höchstens 600; Tipps (−50/100/150) und „nur Interpret“ (½) → Vielfache von 50
  'gold-record': v => v >= 0 && v <= 15,                      // erreichte Stufe
  'hit-or-miss': v => v >= 0 && v <= 8000 && v % 10 === 0,   // Punkte in 60 s: höchstens ~200 Karten × 40
};
// Highscores (Allzeit-Rekorde): nur vergleichbare Einstellungen, je Spiel eine Kategorie (cat) pro Stufe und Modus
const LB_HIGH = {
  'older-or-newer': { cat: /^(easy|normal|hard|pro)\.(show|blind)$/, ok: v => v >= 1 && v <= 3000 },   // längste Serie (Songauswahl „Alle“)
  'gold-record': { cat: /^dia\.(easy|normal|hard)$/, ok: v => v >= 1 && v <= 100000 },             // wie oft Diamant (15/15) je Schwierigkeit
  'hit-or-miss': { cat: /^(60s|sd)\.(easy|normal|hard)$/, ok: v => v >= 1 && v <= 8000 },                                 // Punkte (60 s) bzw. richtig in Folge (Sudden Death)
  'on-tour': { cat: /^(main|all)$/, ok: v => v >= 1 && v <= 3000 },   // Sterne: Haupt-Tour mit Bonus-Stationen bzw. alle Touren zusammen (mit Luft nach oben)
  // Needle Drop: Punkte je Kategorie und Stufe (10 Songs × höchstens 600) – Kategorien wie ND_CATS in shared/js/sync.js
  // 5 Songs × höchstens 600 (seit 28.11.2026 – vorher 10 Songs ohne „.5“; alte Einträge bleiben in der Tabelle, werden aber nicht mehr gezeigt)
  'needle-drop': { cat: /^(70s|80s|90s|00s|10s|20s|pop|rap|rnb|rock|edm|latin|derap|depop|schlager|ndw|now|billion|tiktok|film|disney|esc)\.(easy|normal|hard)\.5$/, ok: v => v >= 1 && v <= 3000, best: '%.5' },
};
// Serien der Tages-Challenge: aktuelle Serie in Tagen. Sie kann auch sinken (verpasster Tag), darum immer übernommen.
// Gezeigt wird sie nur, wenn sie zuletzt gestern oder heute gemeldet wurde – sonst ist sie wahrscheinlich gerissen.
const LB_STREAK = { 'needle-drop': true, 'gold-record': true, 'hit-or-miss': true };
// nur eigene Einträge (sonst gälten „constructor“, „toString“ … als Spiel und brächten den Server zum Absturz)
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : undefined;
const STREAK_MAX = 3650;
const LB_TOP = 25;
const LB_REPORTS = 3;                        // so viele Meldungen (verschiedene Melder) blenden einen Namen aus
// Öffentliche Kennung eines Eintrags (zum Melden/Ausblenden) – aus der Prüfsumme abgeleitet, verrät sie nicht
/** Alles, was an einem Code hängt, auf eine andere Prüfsumme umschreiben (Bestenliste, Meldungen, Passkeys) */
async function rekey(env, from, to, keepPasskeys) {
  return [
    env.DB.prepare('UPDATE lb_score SET id = ? WHERE id = ?').bind(to, from),
    env.DB.prepare('UPDATE lb_high SET id = ? WHERE id = ?').bind(to, from),
    env.DB.prepare('UPDATE lb_streak SET id = ? WHERE id = ?').bind(to, from),
    // pid bleibt: Spieler, die diesen Namen ausgeblendet haben (hub.lbBlock auf ihren Geräten), sehen ihn auch nach dem Umzug nicht
    env.DB.prepare('UPDATE lb_player SET id = ?, pid = COALESCE(pid, ?) WHERE id = ?').bind(to, await pidOf(from), from),
    env.DB.prepare('UPDATE lb_report SET target = ? WHERE target = ?').bind(to, from),
    env.DB.prepare("UPDATE lb_report SET reporter = 'c:' || ? WHERE reporter = 'c:' || ?").bind(to, from),
    keepPasskeys ? env.DB.prepare('UPDATE passkey SET id = ? WHERE id = ?').bind(to, from) : env.DB.prepare('DELETE FROM passkey WHERE id = ?').bind(from),
  ];
}
const ALIAS_KEEP = 30 * 864e5;
/** Alte Prüfsumme (Gerät noch nicht aktualisiert) → neue, solange die Weiterleitung gilt */
async function resolveId(env, id) {
  if (!id) return id;
  const a = await env.DB.prepare('SELECT new FROM sync_alias WHERE old = ? AND until > ?').bind(id, Date.now()).first().catch(() => null);
  return a?.new || id;
}
const pidOf = async id => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jukebox-lb-pid|' + id)))]
  .map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
// Zahl der Meldungen seit der letzten Namensänderung – als Spalte „rep“ in den Listen
// Jeder mitmachende Melder zählt einmal, alle anonymen Meldungen (Anschluss, täglich neue Prüfsumme) zusammen höchstens einmal –
// sonst könnte eine einzelne Person über mehrere Tage oder IP-Wechsel einen Namen allein ausblenden
const REP = "((SELECT COUNT(*) FROM lb_report rp WHERE rp.target = p.id AND rp.at > p.updated AND rp.reporter LIKE 'c:%')"
  + " + (SELECT COUNT(*) > 0 FROM lb_report rp WHERE rp.target = p.id AND rp.at > p.updated AND rp.reporter LIKE 'i:%')) AS rep";
const REPORTS_PER_DAY = 20;                  // Meldungen pro Anschluss und Tag
const REPORT_KEEP = 90 * 864e5;              // Meldungen 90 Tage aufheben
const LB_KEEP = 60 * 864e5;                  // Tagesergebnisse 60 Tage aufheben (die Woche braucht nur 7)
const TZ = 'Europe/Berlin';                  // Tageswechsel wie in den Spielen
const berlinDay = (off = 0) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: TZ });
function weekStart() {                       // Montag dieser Woche (deutsche Zeit)
  const noon = Date.parse(berlinDay() + 'T12:00:00Z'), wd = (new Date(noon).getUTCDay() + 6) % 7;
  return new Date(noon - wd * 864e5).toISOString().slice(0, 10);
}
// Namen: unsichtbare Zeichen raus, Länge begrenzen, grobe Beleidigungen und Links ablehnen.
//   BAD_ANY:  eindeutig – auch mitten im Namen bzw. zusammengeschrieben („FickDich“, „Hurensohn“)
//   BAD_WORD: kurz und steckt auch in harmlosen Namen („Ignazio“, „Scunthorpe“, „Penistone“, „Ansporn“) – darum nur als
//             eigenes Wort, gern mit Endung („Spasti“, „Nazis“, „Bitchy“)
const BAD_ANY = ['hitler', 'siegheil', 'fick', 'fotze', 'hurensohn', 'wichser', 'missgeburt', 'schwuchtel', 'nigg', 'kanake', 'fuck', 'faggot'];
const BAD_WORD = ['nazi', 'hure', 'schlampe', 'spast', 'neger', 'cunt', 'bitch', 'whore', 'retard', 'penis', 'vagina', 'porn', 'porno'];
const ENDINGS = ['', 's', 'e', 'en', 'er', 'in', 'innen', 'i', 'y', 'ie', 'ies', 'es'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', '$': 's' };
const CONF = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', к: 'k', м: 'm', т: 't', в: 'b', н: 'h', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ԛ: 'q', ԝ: 'w',
  α: 'a', ε: 'e', ο: 'o', ρ: 'p', ι: 'i', υ: 'u', κ: 'k', ν: 'v', τ: 't' };
function cleanName(n) {
  const s = String(n || '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g, '').replace(/\s+/g, ' ').trim();
  const len = [...s].length;
  if (len < 2 || len > 24) return null;
  if (/https?:|www\.|\.(de|com|net|org|io)\b/i.test(s)) return null;                       // keine Links
  // „unsichtbare“ Füllzeichen und Namen ganz ohne sichtbares Zeichen (nur Akzente, Steuer-/Formatzeichen); Symbole wie ♪♪ bleiben erlaubt
  if (/[\u115f\u1160\u3164\u2800\uffa0]/.test(s) || !/[^\p{M}\p{C}\p{Z}]/u.test(s)) return null;
  // Prüftext: Breitschrift/Akzente weg (NFKD), ähnlich aussehende kyrillische/griechische Buchstaben → lateinische
  const low = s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[аеорсухкмтвніјѕԁԛԝαεοριυκντ]/g, c => CONF[c] || c).replace(/[0134578@$]/g, c => LEET[c]);
  const flat = low.replace(/[^a-zäöüß]/g, ''), words = low.split(/[^a-zäöüß]+/).filter(Boolean);
  if (BAD_ANY.some(b => flat.includes(b))) return null;
  if (words.some(w => BAD_WORD.some(b => w.startsWith(b) && ENDINGS.includes(w.slice(b.length))))) return null;
  return s;
}
// Nur Bild-Emoji (mit Verbinder, Variante und Hautton) – keine Ziffern, #, *, Buchstaben-Flaggen oder unsichtbaren Tag-Zeichen
const cleanEmoji = e => { const s = [...String(e || '')].slice(0, 8).join(''); return /^(?:\p{Extended_Pictographic}|\u200d|\ufe0f|[\u{1F3FB}-\u{1F3FF}])+$/u.test(s) && /\p{Extended_Pictographic}/u.test(s) ? s : '🎧'; };

async function leaderboard(action, body, env, json, request) {
  const id = await resolveId(env, typeof body.id === 'string' && /^[0-9a-f]{32}$/.test(body.id) ? body.id : null);
  const known = async () => !!id && !!await env.DB.prepare('SELECT 1 FROM sync WHERE id = ?').bind(id).first();
  const player = async () => !!id && !!await env.DB.prepare('SELECT 1 FROM lb_player WHERE id = ?').bind(id).first();
  // Eintrag für die Liste: gemeldete Namen ausgeblendet (außer für den Spieler selbst)
  const pubRow = async (x, extra = {}) => {
    const me = !!id && x.id === id, hidden = !me && (x.rep || 0) >= LB_REPORTS;
    const reported = me && (x.rep || 0) >= LB_REPORTS;   // der Spieler selbst erfährt, dass sein Name für andere ausgeblendet ist
    return { rank: x.rank, name: hidden ? '' : x.name, emoji: hidden ? '🎧' : x.emoji, score: x.score, ...extra, pid: x.pid || await pidOf(x.id),
      ...(hidden ? { hidden: true } : {}), ...(reported ? { reported: true } : {}), me };
  };
  const out = async (results, extra, more = {}) => {
    const mine = id ? results.findIndex(x => x.id === id) : -1;
    return json({ joined: await player(), n: results.length, ...more, top: await Promise.all(results.slice(0, LB_TOP).map(x => pubRow(x, extra(x)))),
      me: mine >= LB_TOP ? await pubRow(results[mine], extra(results[mine])) : null });
  };

  if (action === 'join') {
    if (!await known()) return json({ error: 'unknown' }, 404);
    const name = cleanName(body.name);
    if (!name) return json({ error: 'name' }, 400);
    await env.DB.prepare('INSERT INTO lb_player (id, name, emoji, updated, pid) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET emoji = excluded.emoji, pid = COALESCE(lb_player.pid, excluded.pid),'
      + ' updated = CASE WHEN lb_player.name = excluded.name THEN lb_player.updated ELSE excluded.updated END, name = excluded.name')   // nur ein neuer Name setzt Meldungen zurück
      .bind(id, name, cleanEmoji(body.emoji), Date.now(), await pidOf(id)).run();
    return json({ ok: true, name });
  }
  if (action === 'report') {
    const pid = typeof body.pid === 'string' && /^[0-9a-f]{16}$/.test(body.pid) ? body.pid : null;
    if (!pid) return json({ error: 'bad pid' }, 400);
    if (await bump(env, 'rep|' + await ipKey(request, env)) > REPORTS_PER_DAY) return json({ error: 'limit' }, 429);
    // Kennung direkt nachschlagen (Spalte pid); ältere Einträge ohne pid einmalig nachtragen
    let target = (await env.DB.prepare('SELECT id FROM lb_player WHERE pid = ?').bind(pid).first())?.id || null;
    if (!target) {
      const { results } = await env.DB.prepare('SELECT id FROM lb_player WHERE pid IS NULL').all();
      for (const r of results) { const p = await pidOf(r.id); await env.DB.prepare('UPDATE lb_player SET pid = ? WHERE id = ?').bind(p, r.id).run(); if (p === pid) target = r.id; }
    }
    if (!target) return json({ error: 'unknown' }, 404);
    if (target === id) return json({ error: 'self' }, 400);
    // Melder: sein Code (wenn bei der Bestenliste) – sonst der Anschluss (Prüfsumme, täglich neu). Jeder zählt pro Name einmal.
    // Mehrere Codes über denselben Anschluss zählen zusammen nur einmal als Code (danach als Anschluss) – sonst könnte
    // eine Person mit 3 neuen Codes allein jeden Namen ausblenden
    const ip = await ipKey(request, env), isPlayer = await player();
    // hat dieser Code den Namen schon gemeldet, bleibt es seine eine Meldung (erneut melden zählt nicht doppelt)
    const mine = isPlayer && await env.DB.prepare('SELECT 1 FROM lb_report WHERE target = ? AND reporter = ?').bind(target, 'c:' + id).first();
    const sameIp = mine ? 1 : await bump(env, 'rpt|' + ip + '|' + target);
    const reporter = isPlayer && sameIp <= 1 ? 'c:' + id : 'i:' + ip;
    const reason = ['insult', 'inappropriate', 'spam', 'other'].includes(body.reason) ? body.reason : 'other';
    await env.DB.prepare('INSERT INTO lb_report (target, reporter, at, reason) VALUES (?, ?, ?, ?) ON CONFLICT(target, reporter) DO UPDATE SET at = excluded.at, reason = excluded.reason').bind(target, reporter, Date.now(), reason).run();   // auch nach Namenswechsel erneut meldbar
    return json({ ok: true });
  }
  if (action === 'leave') {
    if (!id) return json({ error: 'bad id' }, 400);
    await env.DB.batch([env.DB.prepare("DELETE FROM lb_report WHERE target = ? OR reporter = 'c:' || ?").bind(id, id), env.DB.prepare('DELETE FROM lb_score WHERE id = ?').bind(id), env.DB.prepare('DELETE FROM lb_high WHERE id = ?').bind(id), env.DB.prepare('DELETE FROM lb_streak WHERE id = ?').bind(id),
      env.DB.prepare('DELETE FROM lb_player WHERE id = ?').bind(id)]);
    return json({ ok: true });
  }
  if (action === 'high') {
    if (!await player()) return json({ error: 'not joined' }, 403);
    const list = (Array.isArray(body.scores) ? body.scores : []).slice(0, 40)   // alle Highscore-Kategorien aller Spiele (derzeit 17)
      .filter(x => x && own(LB_HIGH, x.game) && typeof x.cat === 'string' && own(LB_HIGH, x.game).cat.test(x.cat) && Number.isInteger(x.score) && own(LB_HIGH, x.game).ok(x.score));
    // Nur höher wird übernommen; der Zeitpunkt zählt bei Gleichstand (wer den Wert zuerst hatte, steht vorne)
    if (list.length) await env.DB.batch(list.map(x => env.DB.prepare(
      'INSERT INTO lb_high (id, game, cat, score, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id, game, cat) DO UPDATE SET score = excluded.score, at = excluded.at WHERE excluded.score > lb_high.score')
      .bind(id, x.game, x.cat, x.score, Date.now())));
    return json({ ok: true, saved: list.length });
  }
  if (action === 'score') {
    if (!await player()) return json({ error: 'not joined' }, 403);
    const days = [berlinDay(-1), berlinDay(), berlinDay(1)];      // gestern bis morgen (andere Zeitzonen, spät am Abend gespielt)
    const list = (Array.isArray(body.scores) ? body.scores : []).slice(0, 6)
      .filter(x => x && own(LB_GAMES, x.game) && days.includes(x.day) && Number.isInteger(x.score) && own(LB_GAMES, x.game)(x.score));
    if (list.length) await env.DB.batch(list.map(x =>
      env.DB.prepare('INSERT INTO lb_score (id, game, day, score, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id, game, day) DO NOTHING').bind(id, x.game, x.day, x.score, Date.now())));
    return json({ ok: true, saved: list.length });
  }
  if (action === 'streak') {
    if (!await player()) return json({ error: 'not joined' }, 403);
    const list = (Array.isArray(body.scores) ? body.scores : []).slice(0, 4)
      .filter(x => x && own(LB_STREAK, x.game) && Number.isInteger(x.score) && x.score >= 0 && x.score <= STREAK_MAX);
    // at = seit wann die Serie diesen Wert hat (bei Gleichstand steht vorne, wer ihn zuerst erreicht hat)
    if (list.length) await env.DB.batch(list.map(x => env.DB.prepare(
      'INSERT INTO lb_streak (id, game, streak, day, at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(id, game) DO UPDATE SET day = ?4,'
      + ' at = CASE WHEN lb_streak.streak = ?3 THEN lb_streak.at ELSE ?5 END, streak = ?3').bind(id, x.game, x.score, berlinDay(), Date.now())));
    return json({ ok: true, saved: list.length });
  }
  if (action === 'list' && body.kind === 'streak') {
    if (!own(LB_STREAK, body.game)) return json({ error: 'game' }, 400);
    const { results } = await env.DB.prepare('WITH r AS (SELECT s.id, p.name, p.emoji, p.pid, s.streak AS score, s.at, ' + REP + ' FROM lb_streak s JOIN lb_player p ON p.id = s.id'
      + ' WHERE s.game = ?1 AND s.day >= ?2 AND s.streak > 0)'
      + ' SELECT id, name, emoji, pid, score, at, rep, RANK() OVER (ORDER BY score DESC) AS rank FROM r ORDER BY score DESC, at ASC').bind(body.game, berlinDay(-1)).all();
    return out(results, () => ({}));
  }
  if (action === 'list' && body.kind === 'high') {
    const H = own(LB_HIGH, body.game);
    // cat 'best' (nur wo H.best): je Spieler sein höchster Wert über alle Kategorien – mit der Kategorie, in der er ihn geholt hat
    const best = !!H?.best && body.cat === 'best';
    if (!H || typeof body.cat !== 'string' || !(best || H.cat.test(body.cat))) return json({ error: 'game' }, 400);
    const src = best
      ? 'SELECT id, name, emoji, pid, score, at, cat, rep FROM (SELECT h.id, p.name, p.emoji, p.pid, h.score, h.at, h.cat, ' + REP + ', ROW_NUMBER() OVER (PARTITION BY h.id ORDER BY h.score DESC, h.at ASC) AS n'
        + ' FROM lb_high h JOIN lb_player p ON p.id = h.id WHERE h.game = ?1 AND h.cat LIKE ?2) WHERE n = 1'   // best = Muster der gültigen Kategorien
      : 'SELECT h.id, p.name, p.emoji, p.pid, h.score, h.at, NULL AS cat, ' + REP + ' FROM lb_high h JOIN lb_player p ON p.id = h.id WHERE h.game = ?1 AND h.cat = ?2';
    const { results } = await env.DB.prepare('WITH r AS (' + src + ')'
      + ' SELECT id, name, emoji, pid, score, at, cat, rep, RANK() OVER (ORDER BY score DESC) AS rank FROM r ORDER BY score DESC, at ASC').bind(...(best ? [body.game, typeof H.best === 'string' ? H.best : '%'] : [body.game, body.cat])).all();
    return out(results, x => (x.cat ? { cat: x.cat } : {}));
  }
  if (action === 'list') {
    const game = own(LB_GAMES, body.game) ? body.game : null;
    if (!game) return json({ error: 'game' }, 400);
    const week = body.range === 'week', from = week ? weekStart() : berlinDay(), to = berlinDay();
    // Je Spieler: Punkte (heute bzw. Summe der Woche); bei Gleichstand steht vorne, wer früher fertig war
    const rows = 'SELECT s.id, p.name, p.emoji, p.pid, SUM(s.score) AS score, COUNT(*) AS days, MAX(s.at) AS at, ' + REP + ' FROM lb_score s JOIN lb_player p ON p.id = s.id'
      + ' WHERE s.game = ?1 AND s.day >= ?2 AND s.day <= ?3 GROUP BY s.id';
    const { results } = await env.DB.prepare('WITH r AS (' + rows + ') SELECT id, name, emoji, pid, score, days, at, rep, RANK() OVER (ORDER BY score DESC) AS rank FROM r ORDER BY score DESC, at ASC')
      .bind(game, from, to).all();
    return out(results, x => ({ days: x.days }), { from, to });
  }
  return json({ error: 'not found' }, 404);
}
async function ipKey(request, env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${env.SALT || 'jukebox'}|${day()}|${ip}`));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/* ---------- Passkeys (WebAuthn, ohne Bibliothek: Prüfen mit WebCrypto) ---------- */
const PK_MAX = 10;                            // Passkeys pro Code
const PK_TTL = 5 * 60e3;                      // Gültigkeit einer Herausforderung
const PK_CHALLENGES_PER_DAY = 300;            // Herausforderungen pro Anschluss und Tag
const PK_FAILS_PER_DAY = 30;                  // fehlgeschlagene Anmeldungen pro Anschluss und Tag
const WRAPPED_RE = /^[A-Za-z0-9+/=]{20,200}$/;
const enc8 = s => new TextEncoder().encode(s);
const b64u = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const eqBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
async function hmac(env, msg) {
  const k = await crypto.subtle.importKey('raw', enc8('pk|' + (env.SALT || 'jukebox')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc8(msg)));
}
// Zähler pro Anschluss und Tag (Tabelle limits); gibt den neuen Stand zurück
async function bump(env, key) {
  const r = await env.DB.prepare('INSERT INTO limits (k, n, day) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n').bind(key, day()).first();
  return r?.n || 0;
}
async function count(env, key) {
  const r = await env.DB.prepare('SELECT n FROM limits WHERE k = ? AND day = ?').bind(key, day()).first();
  return r?.n || 0;
}
// Herausforderung: Zufall + Zeit + (optional) Code-Prüfsumme, mit HMAC signiert – und einmal verwendbar (Tabelle pk_challenge)
async function newChallenge(env, id = '') {
  const r = b64u(crypto.getRandomValues(new Uint8Array(18))), t = Date.now().toString(36);
  const ch = `${r}.${t}.${b64u(await hmac(env, `${r}.${t}.${id}`))}`;
  await env.DB.prepare('INSERT INTO pk_challenge (c, exp) VALUES (?, ?)').bind(r, Date.now() + PK_TTL).run();
  return ch;
}
// Prüft Signatur und Alter und verbraucht die Herausforderung (eine zweite Verwendung schlägt fehl)
async function useChallenge(env, ch, id = '') {
  const [r, t, sig] = String(ch || '').split('.');
  if (!r || !t || !sig || Date.now() - parseInt(t, 36) > PK_TTL) return false;
  if (b64u(await hmac(env, `${r}.${t}.${id}`)) !== sig) return false;
  const row = await env.DB.prepare('DELETE FROM pk_challenge WHERE c = ? AND exp > ? RETURNING c').bind(r, Date.now()).first();
  return !!row;
}
// Gemeinsame Prüfung von clientDataJSON und authenticatorData (Art, Herausforderung, Herkunft, Domain, Nutzer bestätigt).
// → { clientData, authData } oder { why } (Grund der Ablehnung – wird gezählt, damit Probleme einzelner Browser auffallen)
async function checkClient(clientDataB64, authDataB64, type, challenge, origin) {
  let cd, clientData, authData;
  try { clientData = unb64u(clientDataB64); authData = unb64u(authDataB64); cd = JSON.parse(new TextDecoder().decode(clientData)); } catch { return { why: 'parse' }; }
  if (cd.type !== type) return { why: 'type' };
  if (cd.challenge !== b64u(enc8(challenge))) return { why: 'challenge' };
  if (!ALLOWED.includes(cd.origin) || cd.origin !== origin) return { why: 'origin' };
  if (authData.length < 37) return { why: 'short' };
  const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc8(new URL(cd.origin).hostname.replace(/^www\./, ''))));
  if (!eqBytes(authData.subarray(0, 32), rpHash)) return { why: 'rp' };
  const flags = authData[32];
  if (!(flags & 1)) return { why: 'up' };                       // UP: Nutzer anwesend
  if (!(flags & 4)) return { why: 'uv' };                       // UV: Face ID / Fingerabdruck / Gerätecode
  return { clientData, authData };
}
// Kleiner CBOR-Leser (nur was ein COSE-Schlüssel braucht)
function cbor(u8, pos = 0) {
  const head = () => {
    const b = u8[pos++], mt = b >> 5, ai = b & 31;
    let v = ai;
    if (ai === 24) v = u8[pos++];
    else if (ai === 25) { v = (u8[pos] << 8) | u8[pos + 1]; pos += 2; }
    else if (ai === 26) { v = ((u8[pos] << 24) >>> 0) + (u8[pos + 1] << 16) + (u8[pos + 2] << 8) + u8[pos + 3]; pos += 4; }
    else if (ai > 26) throw new Error('cbor');
    return [mt, v];
  };
  const item = () => {
    const [mt, v] = head();
    if (mt === 0) return v;
    if (mt === 1) return -1 - v;
    if (mt === 2) { const out = u8.slice(pos, pos + v); pos += v; return out; }
    if (mt === 3) { const out = new TextDecoder().decode(u8.slice(pos, pos + v)); pos += v; return out; }
    if (mt === 4) { const a = []; for (let i = 0; i < v; i++) a.push(item()); return a; }
    if (mt === 5) { const m = new Map(); for (let i = 0; i < v; i++) { const k = item(); m.set(k, item()); } return m; }
    throw new Error('cbor');
  };
  return item();
}
// Beim Anlegen: Kennung und öffentlicher Schlüssel stehen in authenticatorData (attested credential data).
// Die Kennung muss zur gemeldeten passen; den Schlüssel (P-256) nehmen wir von dort statt vom Browser (getPublicKey fehlt manchmal).
const P256_SPKI = [0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00, 0x04];
function attested(authData, cred) {
  if (!(authData[32] & 0x40) || authData.length < 55) return { why: 'no-at' };
  const len = (authData[53] << 8) | authData[54];
  if (authData.length < 55 + len) return { why: 'at-short' };
  if (b64u(authData.subarray(55, 55 + len)) !== cred) return { why: 'cred' };
  try {
    const k = cbor(authData, 55 + len);
    if (k.get(1) === 2 && k.get(3) === -7 && k.get(-1) === 1 && k.get(-2)?.length === 32 && k.get(-3)?.length === 32)
      return { alg: -7, publicKey: btoa(String.fromCharCode(...P256_SPKI, ...k.get(-2), ...k.get(-3))) };
    if (k.get(1) === 3 && k.get(3) === -257) return { alg: -257 };   // RSA (Windows Hello): Schlüssel als SPKI vom Browser
    return { why: 'cose' };
  } catch { return { why: 'cbor' }; }
}
// ECDSA-Signaturen kommen als DER, WebCrypto erwartet r||s (je 32 Byte)
function derToRaw(der) {
  let i = 2; if (der[1] & 0x80) i += der[1] & 0x7f;
  const read = () => { i++; let len = der[i++]; let v = der.subarray(i, i + len); i += len; while (v.length > 32 && v[0] === 0) v = v.subarray(1); const out = new Uint8Array(32); out.set(v, 32 - v.length); return out; };
  const r = read(), s = read(), raw = new Uint8Array(64); raw.set(r); raw.set(s, 32); return raw;
}
async function verifySig(row, authData, clientData, sigB64) {
  try {
    const data = new Uint8Array([...authData, ...new Uint8Array(await crypto.subtle.digest('SHA-256', clientData))]);
    const spki = unb64u(row.public_key), sig = unb64u(sigB64);
    if (row.alg === -7) {
      const k = await crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, derToRaw(sig), data);
    }
    if (row.alg === -257) {
      const k = await crypto.subtle.importKey('spki', spki, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
      return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, sig, data);
    }
  } catch {}
  return false;
}
// Anmeldung (webauthn.get) mit gespeichertem Passkey prüfen; zählt Fehlversuche pro Anschluss
async function checkAssertion(env, body, origin, challengeId, ip) {
  const fails = 'pkf|' + ip;
  if (await count(env, fails) >= PK_FAILS_PER_DAY) return { error: 'limit', status: 429 };
  const fail = async (error, status, why = error) => { await bump(env, fails); await bump(env, `pkw|get-${why}|${ip.slice(0, 8)}`); return { error, status, why }; };
  const cred = typeof body.cred === 'string' && /^[A-Za-z0-9_-]{16,700}$/.test(body.cred) ? body.cred : null;
  if (!cred || !await useChallenge(env, body.challenge, challengeId)) return fail('challenge', 400);
  const row = await env.DB.prepare('SELECT * FROM passkey WHERE cred = ?').bind(cred).first();
  if (!row) return fail('unknown', 404);
  const c = await checkClient(body.clientData, body.authData, 'webauthn.get', body.challenge, origin);
  if (c.why) return fail('client', 401, c.why);
  if (!await verifySig(row, c.authData, c.clientData, body.signature)) return fail('signature', 401);
  return { row };
}
// Ablauf: options → register (Passkey angelegt; „wrapped“ gleich mit, wenn der Browser das Geheimnis schon beim Anlegen liefert)
// → sonst complete (erste Anmeldung mit dem Passkey liefert das Geheimnis, dann wird der verschlüsselte Code gespeichert).
// Ein Passkey ohne verschlüsselten Code ist „ausstehend“ (wrapped = ''): Er steht in der Liste und kann später fertig verbunden werden.
async function passkey(action, body, env, json, origin, request) {
  const id = await resolveId(env, typeof body.id === 'string' && /^[0-9a-f]{32}$/.test(body.id) ? body.id : null);
  const cred = typeof body.cred === 'string' && /^[A-Za-z0-9_-]{16,700}$/.test(body.cred) ? body.cred : null;
  const known = async () => !!id && !!await env.DB.prepare('SELECT 1 FROM sync WHERE id = ?').bind(id).first();
  const ip = await ipKey(request, env);
  if (action === 'options') {
    if (await bump(env, 'pkc|' + ip) > PK_CHALLENGES_PER_DAY) return json({ error: 'limit' }, 429);
    return json({ challenge: await newChallenge(env, id || '') });
  }
  if (action === 'register') {
    if (!id || !cred || !await known()) return json({ error: 'unknown' }, 404);
    // Abgelehnt: Grund zählen (Tabelle limits, ohne Personenbezug), damit Probleme einzelner Browser auffallen
    const reject = async (error, why) => { await bump(env, `pkw|reg-${why}|${ip.slice(0, 8)}`); return json({ error, why }, 400); };
    if (!await useChallenge(env, body.challenge, id)) return reject('challenge', 'challenge');
    const c = await checkClient(body.clientData, body.authData, 'webauthn.create', body.challenge, origin);
    if (c.why) return reject('client', c.why);
    const at = attested(c.authData, cred);
    if (at.why) return reject('client', at.why);
    const alg = at.alg, publicKey = at.publicKey || body.publicKey;
    if (typeof publicKey !== 'string' || !/^[A-Za-z0-9+/=]{40,800}$/.test(publicKey)) return reject('key', 'key');
    const wrapped = body.wrapped == null ? '' : body.wrapped;
    if (wrapped && (typeof wrapped !== 'string' || !WRAPPED_RE.test(wrapped))) return reject('wrapped', 'wrapped');
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM passkey WHERE id = ?').bind(id).first();
    if ((n?.n || 0) >= PK_MAX) return json({ error: 'max' }, 409);
    const label = String(body.label || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 40) || 'Passkey';
    const now = Date.now();
    const res = await env.DB.prepare('INSERT INTO passkey (cred, id, public_key, alg, wrapped, label, created, used) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(cred) DO NOTHING')
      .bind(cred, id, publicKey, alg, wrapped, label, now, now).run();
    if (res.meta.changes !== 1) return json({ error: 'exists' }, 409);
    // Ältere unfertige Einträge dieses Codes vom selben Gerät/Passwortmanager (gleiche Bezeichnung) weg – der hat sie ersetzt.
    // Unfertige anderer Geräte bleiben (dort fehlt nur noch „Jetzt bestätigen“), sonst räumt sie die Nacht-Aufräumung nach 30 Tagen.
    await env.DB.prepare("DELETE FROM passkey WHERE id = ? AND wrapped = '' AND cred != ? AND label = ?").bind(id, cred, label).run();
    return json({ ok: true, pending: !wrapped });
  }
  if (action === 'complete') {
    if (!id || !await known()) return json({ error: 'unknown' }, 404);
    if (typeof body.wrapped !== 'string' || !WRAPPED_RE.test(body.wrapped)) return json({ error: 'wrapped' }, 400);
    const a = await checkAssertion(env, body, origin, id, ip);
    if (a.error) return json({ error: a.error, why: a.why }, a.status);
    if (a.row.id !== id) return json({ error: 'unknown' }, 404);
    if (a.row.wrapped) return json({ ok: true });                // schon fertig (z. B. doppelt getippt)
    await env.DB.prepare("UPDATE passkey SET wrapped = ?, used = ? WHERE cred = ? AND wrapped = ''").bind(body.wrapped, Date.now(), a.row.cred).run();
    return json({ ok: true });
  }
  if (action === 'login') {
    const a = await checkAssertion(env, body, origin, '', ip);
    if (a.error) return json({ error: a.error, why: a.why }, a.status);
    if (!a.row.wrapped) return json({ error: 'pending' }, 409);
    if (!await env.DB.prepare('SELECT 1 FROM sync WHERE id = ?').bind(a.row.id).first()) return json({ error: 'gone' }, 410);
    await env.DB.prepare('UPDATE passkey SET used = ? WHERE cred = ?').bind(Date.now(), a.row.cred).run();
    return json({ wrapped: a.row.wrapped });
  }
  if (action === 'list') {
    if (!id) return json({ error: 'unknown' }, 404);
    const { results } = await env.DB.prepare("SELECT cred, label, created, used, wrapped = '' AS pending FROM passkey WHERE id = ? ORDER BY created").bind(id).all();
    return json({ keys: results.map(k => ({ ...k, pending: !!k.pending })) });
  }
  if (action === 'delete') {
    if (!id || !cred) return json({ error: 'unknown' }, 404);
    await env.DB.prepare('DELETE FROM passkey WHERE id = ? AND cred = ?').bind(id, cred).run();
    return json({ ok: true });
  }
  return json({ error: 'not found' }, 404);
}

// Encore „Mit Freunden“: ein Raum je Spiel (Durable Object, siehe encore-room.js)
export { EncoreRoom } from './encore-room.js';
import { newCode } from './encore-room.js';
const ROOMS_PER_DAY = 40;
// nur lokal (npx wrangler dev --var ENC_DEV:1): jede localhost-Adresse darf
const devOrigin = (origin, env) => !!env.ENC_DEV && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
async function encore(path, request, env, json, origin) {
  if (path === '/enc/room') {
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    try {   // höchstens ROOMS_PER_DAY neue Räume pro Anschluss und Tag (fehlt die Tabelle, z. B. lokal, geht es ohne)
      const k = 'enc:' + (await ipKey(request, env)).slice(0, 28);
      const lim = await env.DB.prepare('INSERT INTO limits (k, n, day) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n').bind(k, day()).first();
      if ((lim?.n || 0) > ROOMS_PER_DAY) return json({ error: 'limit' }, 429);
    } catch {}
    for (let i = 0; i < 5; i++) {
      const code = newCode();
      const r = await env.ENC.get(env.ENC.idFromName(code)).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ code }) });
      if (r.ok) return json({ code });
    }
    return json({ error: 'busy' }, 503);
  }
  const m = path.match(/^\/enc\/ws\/([A-Z0-9]{5})$/);
  if (!m) return json({ error: 'not found' }, 404);
  if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'websocket' }, 426);
  if (!ALLOWED.includes(origin) && !devOrigin(origin, env)) return json({ error: 'origin' }, 403);
  return env.ENC.get(env.ENC.idFromName(m[1])).fetch(request);
}

// Bingo-Lobbys: ein Raum je Lobby (Durable Object, siehe bingo-room.js) – früher Firebase
export { BingoRoom } from './bingo-room.js';
import { newBingoCode, bingoUid } from './bingo-room.js';
const BINGO_LOBBIES_PER_DAY = 30;
async function bingo(path, request, env, json, origin) {
  if (path === '/mb/room') {
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    let body; try { body = JSON.parse((await request.text()).slice(0, 500)); } catch { return json({ error: 'bad json' }, 400); }
    const uid = await bingoUid(body?.key);
    if (!uid) return json({ error: 'key' }, 400);
    const want = typeof body.code === 'string' && /^[A-Z0-9]{4,8}$/.test(body.code) ? body.code : null;
    try {   // höchstens BINGO_LOBBIES_PER_DAY neue Lobbys pro Anschluss und Tag (fehlt die Tabelle, z. B. lokal, geht es ohne)
      const k = 'mb:' + (await ipKey(request, env)).slice(0, 29);
      if (await bump(env, k) > BINGO_LOBBIES_PER_DAY) return json({ error: 'limit' }, 429);
    } catch {}
    for (let i = 0; i < (want ? 1 : 6); i++) {
      const code = want || newBingoCode();
      const r = await env.MB.get(env.MB.idFromName(code)).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ uid }) });
      if (r.ok) return json({ code });
    }
    return json({ error: want ? 'taken' : 'busy' }, want ? 409 : 503);
  }
  const m = path.match(/^\/mb\/ws\/([A-Z0-9]{4,8})$/);
  if (!m) return json({ error: 'not found' }, 404);
  if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'websocket' }, 426);
  if (!ALLOWED.includes(origin) && !devOrigin(origin, env)) return json({ error: 'origin' }, 403);
  const ip = await ipKey(request, env);   // Bremse für falsche Codes zählt der Raum selbst (bingo-room.js missed)
  const req = new Request(request); req.headers.set('x-mb-ip', ip);
  return env.MB.get(env.MB.idFromName(m[1])).fetch(req);
}

// Geo-Spiel (Pinfall) – Party-Räume: ein Raum je Party (Durable Object, siehe geo-room.js), aufgebaut wie die Bingo-Lobbys.
// Eigene Antworten mit CORS (ALLOWED + lokales Geo-Spiel auf 8898), damit an ALLOWED nichts geändert werden muss.
// Raum anlegen mit Content-Type text/plain: dann gibt es keine Vorab-Anfrage (OPTIONS), deren Antwort ALLOWED folgt.
export { GeoRoom } from './geo-room.js';
import { geoDaily } from './geo-daily.js';
import { newGeoCode, geoUid } from './geo-room.js';
import { useGeoNameFilter } from './geo-room.js';
useGeoNameFilter(n => [...String(n).trim()].length < 2 || cleanName(n) !== null);   // Party: Namen wie in der Bestenliste, ein einzelnes Zeichen bleibt erlaubt
import { geoNames, geoNamesCleanup } from './geo-names.js';
import { geoStat, geoStatCleanup } from './geo-stat.js';
import { geoContent } from './geo-content.js';
import { geoAurora } from './geo-aurora.js';
import { geoFlags } from './geo-flags.js';
const GEO_ROOMS_PER_DAY = 30;
const GEO_ORIGINS = [...ALLOWED, 'http://127.0.0.1:8898', 'http://localhost:8898'];
// Party im WLAN (Nutzer 6.12.2026): das Geo-Spiel vom Mac im Heimnetz (Handys, Fernseher) – nur private Adressen, nur Port 8898
const geoLan = o => /^http:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|[a-z0-9-]+\.local):8898$/i.test(o);
async function geo(path, request, env) {
  const origin = request.headers.get('Origin') || '';
  const okOrigin = GEO_ORIGINS.includes(origin) || devOrigin(origin, env) || geoLan(origin);
  const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Access-Control-Allow-Origin': okOrigin ? origin : ALLOWED[0], 'Vary': 'Origin', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (path === '/geo/room') {
    if (request.method !== 'POST') return out({ error: 'method' }, 405);
    let body; try { body = JSON.parse((await request.text()).slice(0, 500)); } catch { return out({ error: 'bad json' }, 400); }
    const uid = await geoUid(body?.key);
    if (!uid) return out({ error: 'key' }, 400);
    const want = typeof body.code === 'string' && /^[A-Z0-9]{4,8}$/.test(body.code) ? body.code : null;
    try {   // höchstens GEO_ROOMS_PER_DAY neue Räume pro Anschluss und Tag (fehlt die Tabelle, z. B. lokal, geht es ohne)
      const k = 'geo:' + (await ipKey(request, env)).slice(0, 28);
      if (await bump(env, k) > GEO_ROOMS_PER_DAY) return out({ error: 'limit' }, 429);
    } catch {}
    for (let i = 0; i < (want ? 1 : 6); i++) {
      const code = want || newGeoCode();
      const r = await env.GEO.get(env.GEO.idFromName(code)).fetch('https://room/init', { method: 'POST', body: JSON.stringify({ uid }) });
      if (r.ok) return out({ code });
    }
    return out({ error: want ? 'taken' : 'busy' }, want ? 409 : 503);
  }
  const m = path.match(/^\/geo\/ws\/([A-Z0-9]{4,8})$/);
  if (!m) return out({ error: 'not found' }, 404);
  if (request.headers.get('Upgrade') !== 'websocket') return out({ error: 'websocket' }, 426);
  if (!okOrigin) return out({ error: 'origin' }, 403);
  const req = new Request(request); req.headers.set('x-geo-ip', await ipKey(request, env));   // Bremse für falsche Codes zählt der Raum
  return env.GEO.get(env.GEO.idFromName(m[1])).fetch(req);
}

export default {
  // Unerwarteter Fehler (z. B. Datenbank): trotzdem mit CORS antworten – sonst sieht der Browser nur „offline“ und versucht es endlos
  async fetch(request, env) {
    try { return await this.handle(request, env); } catch (e) {
      const origin = request.headers.get('Origin') || '';
      return new Response(JSON.stringify({ error: 'server' }), { status: 500, headers: { 'Access-Control-Allow-Origin': ALLOWED.includes(origin) || devOrigin(origin, env) ? origin : ALLOWED[0], 'Vary': 'Origin', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
  },
  async handle(request, env) {
    const origin = request.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': ALLOWED.includes(origin) || devOrigin(origin, env) ? origin : ALLOWED[0],
      'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

    const path = new URL(request.url).pathname;
    if (path.startsWith('/enc/')) return encore(path, request, env, json, origin);
    if (path.startsWith('/mb/')) return bingo(path, request, env, json, origin);
    if (path.startsWith('/geo/daily/')) return geoDaily(path, request);   // Daily als Datei (geo-daily.js)
    if (/^\/geo\/names?(\/(delete|report))?$/.test(path)) return geoNames(path, request, env, { cleanName, ipKey, bump });   // Spielernamen (geo-names.js, 12.12.2026)
    if (path === '/geo/stat' || path === '/geo/diff') return geoStat(path, request, env, { ipKey, bump });   // anonyme Schwierigkeit (geo-stat.js, 13.12.2026)
    if (path.startsWith('/geo/content/')) return geoContent(path, request);   // Inhalts-Pakete (geo-content.js, Paket 7)
    if (path === '/geo/flags') return geoFlags(path, request);   // Ein-/Ausschalter je Funktion (geo-flags.js, 13.12.2026)
    if (path === '/geo/aurora') return geoAurora(request);   // Polarlicht-Karte von NOAA, zwischengespeichert (geo-aurora.js, 25.12.2026)
    if (path.startsWith('/geo/')) return geo(path, request, env);
    const lb = path.match(/^\/lb\/(join|leave|score|high|streak|list|report)$/);
    if (lb) {
      if (request.method !== 'POST') return json({ error: 'method' }, 405);
      const text = await request.text();
      if (text.length > 4000) return json({ error: 'too large' }, 413);
      let body; try { body = JSON.parse(text); } catch { return json({ error: 'bad json' }, 400); }
      return leaderboard(lb[1], body && typeof body === 'object' ? body : {}, env, json, request);
    }
    const pk = path.match(/^\/pk\/(options|register|complete|login|list|delete)$/);
    if (pk) {
      if (request.method !== 'POST') return json({ error: 'method' }, 405);
      const text = await request.text();
      if (text.length > 12000) return json({ error: 'too large' }, 413);
      let body; try { body = JSON.parse(text); } catch { return json({ error: 'bad json' }, 400); }
      return passkey(pk[1], body && typeof body === 'object' ? body : {}, env, json, origin, request);
    }
    // Umzug auf die langsame Prüfsumme (v2): Gerät kennt den Code, schickt alte und neue Prüfsumme. Daten, Bestenliste und
    // Passkeys ziehen um; die alte bleibt 30 Tage als Weiterleitung für Geräte, die noch die alte Version haben.
    const up = path.match(/^\/sync\/([0-9a-f]{32})\/upgrade$/);
    if (up) {
      if (request.method !== 'POST') return json({ error: 'method' }, 405);
      let to; try { ({ to } = JSON.parse((await request.text()).slice(0, 200))); } catch { return json({ error: 'bad json' }, 400); }
      const from = up[1];
      if (typeof to !== 'string' || !/^[0-9a-f]{32}$/.test(to) || to === from) return json({ error: 'bad data' }, 400);
      if (await env.DB.prepare('SELECT 1 FROM sync WHERE id = ?').bind(to).first()) return json({ ok: true, already: true });
      if (!await env.DB.prepare('SELECT 1 FROM sync WHERE id = ?').bind(from).first()) return json({ error: 'unknown' }, 404);
      await env.DB.batch([
        env.DB.prepare('UPDATE sync SET id = ? WHERE id = ?').bind(to, from),
        ...await rekey(env, from, to, true),
        env.DB.prepare('INSERT INTO sync_alias (old, new, until) VALUES (?, ?, ?) ON CONFLICT(old) DO UPDATE SET new = excluded.new, until = excluded.until').bind(from, to, Date.now() + ALIAS_KEEP),
      ]);
      return json({ ok: true });
    }
    const mv = path.match(/^\/sync\/([0-9a-f]{32})\/move$/);
    if (mv) {
      if (request.method !== 'POST') return json({ error: 'method' }, 405);
      const text = await request.text();
      if (text.length > MAX + 200) return json({ error: 'too large' }, 413);
      let to, data;
      try { ({ to, data } = JSON.parse(text)); } catch { return json({ error: 'bad json' }, 400); }
      const from = await resolveId(env, mv[1]);
      if (typeof to !== 'string' || !/^[0-9a-f]{32}$/.test(to) || to === from || typeof data !== 'string' || !data || data.length > MAX || !/^[A-Za-z0-9+/=]+$/.test(data))
        return json({ error: 'bad data' }, 400);
      if (!await env.DB.prepare('SELECT 1 FROM sync WHERE id = ?').bind(from).first()) return json({ error: 'unknown' }, 404);
      if (await env.DB.prepare('SELECT 1 FROM sync WHERE id = ?').bind(to).first()) return json({ error: 'exists' }, 409);
      // alles in einem Schritt: neuer Stand, alter weg, Bestenliste und Meldungen umschreiben, alte Passkeys löschen
      await env.DB.batch([
        // rev 2: ein gewechselter Code ist benutzt – mit rev 1 löschte ihn die Aufräumung nach 14 Tagen als „nie benutzt“
        env.DB.prepare('INSERT INTO sync (id, rev, data, updated) VALUES (?, 2, ?, ?)').bind(to, data, Date.now()),
        env.DB.prepare('DELETE FROM sync WHERE id = ?').bind(from),
        ...await rekey(env, from, to, false),
        env.DB.prepare('DELETE FROM sync_alias WHERE new = ?').bind(from),   // gewechselter Code: alte Weiterleitungen gelten nicht mehr
      ]);
      return json({ rev: 2 });
    }
    const m = path.match(/^\/sync\/([0-9a-f]{32})$/);
    if (!m) return json({ error: 'not found' }, 404);
    const id = await resolveId(env, m[1]);

    if (request.method === 'GET') {
      const row = await env.DB.prepare('SELECT rev, data FROM sync WHERE id = ?').bind(id).first();
      return row ? json(row) : json({ error: 'unknown' }, 404);
    }
    if (request.method === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM sync WHERE id = ?').bind(id),
        env.DB.prepare('DELETE FROM lb_score WHERE id = ?').bind(id), env.DB.prepare('DELETE FROM lb_high WHERE id = ?').bind(id), env.DB.prepare('DELETE FROM lb_streak WHERE id = ?').bind(id),
        env.DB.prepare('DELETE FROM lb_player WHERE id = ?').bind(id), env.DB.prepare("DELETE FROM lb_report WHERE target = ? OR reporter = 'c:' || ?").bind(id, id),
        env.DB.prepare('DELETE FROM passkey WHERE id = ?').bind(id), env.DB.prepare('DELETE FROM sync_alias WHERE new = ?').bind(id)]);
      return json({ ok: true });
    }
    if (request.method === 'PUT') {
      const body = await request.text();
      if (body.length > MAX + 100) return json({ error: 'too large' }, 413);
      let rev, data;
      try { ({ rev, data } = JSON.parse(body)); } catch { return json({ error: 'bad json' }, 400); }
      if (!Number.isInteger(rev) || rev < 0 || typeof data !== 'string' || !data || data.length > MAX || !/^[A-Za-z0-9+/=]+$/.test(data))
        return json({ error: 'bad data' }, 400);
      const now = Date.now();

      if (rev === 0) {
        // Gibt es den Code schon (zwei Geräte legen gleichzeitig an)? → normaler Konflikt, zählt nicht als neuer Code
        const row = await env.DB.prepare('SELECT rev, data FROM sync WHERE id = ?').bind(id).first();
        if (row) return json(row, 409);
        // Neue Codes pro Anschluss und Tag begrenzen
        const k = await ipKey(request, env);
        const lim = await env.DB.prepare(
          'INSERT INTO limits (k, n, day) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n').bind(k, day()).first();
        if ((lim?.n || 0) > NEW_PER_DAY) return json({ error: 'limit' }, 429);
        const res = await env.DB.prepare('INSERT INTO sync (id, rev, data, updated) VALUES (?, 1, ?, ?) ON CONFLICT(id) DO NOTHING').bind(id, data, now).run();
        if (res.meta.changes === 1) return json({ rev: 1 });
      } else {
        // Nur schreiben, wenn sich seit dem Lesen niemand dazwischengedrängt hat (sonst 409 → Browser führt zusammen und versucht es erneut)
        const res = await env.DB.prepare('UPDATE sync SET rev = rev + 1, data = ?, updated = ? WHERE id = ? AND rev = ?').bind(data, now, id, rev).run();
        if (res.meta.changes === 1) return json({ rev: rev + 1 });
      }
      const row = await env.DB.prepare('SELECT rev, data FROM sync WHERE id = ?').bind(id).first();
      return row ? json(row, 409) : json({ error: 'unknown' }, 404);
    }
    return json({ error: 'method' }, 405);
  },

  async scheduled(event, env) {
    const now = Date.now();
    try { await geoNamesCleanup(env); } catch {}
    try { await geoStatCleanup(env); } catch {}   // anonyme Schwierigkeit (geo-stat.js)   // pinorama-Spielernamen (geo-names.js); fehlt die Tabelle, geht der Rest weiter
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sync WHERE updated < ?').bind(now - KEEP),
      env.DB.prepare('DELETE FROM sync WHERE rev <= 1 AND updated < ?').bind(now - KEEP_UNUSED),
      env.DB.prepare('DELETE FROM limits WHERE day < ?').bind(day()),
      // Bestenliste: alte Tage weg, und alles von Codes, die es nicht mehr gibt
      env.DB.prepare('DELETE FROM lb_score WHERE at < ?').bind(now - LB_KEEP),
      env.DB.prepare('DELETE FROM lb_player WHERE id NOT IN (SELECT id FROM sync)'),
      env.DB.prepare('DELETE FROM lb_score WHERE id NOT IN (SELECT id FROM lb_player)'),
      env.DB.prepare('DELETE FROM lb_high WHERE id NOT IN (SELECT id FROM lb_player)'),
      env.DB.prepare('DELETE FROM lb_streak WHERE id NOT IN (SELECT id FROM lb_player)'),
      env.DB.prepare('DELETE FROM lb_report WHERE target NOT IN (SELECT id FROM lb_player) OR at < ?').bind(now - REPORT_KEEP),
      env.DB.prepare('DELETE FROM passkey WHERE id NOT IN (SELECT id FROM sync)'),
      env.DB.prepare("DELETE FROM passkey WHERE wrapped = '' AND created < ?").bind(now - 30 * 864e5),   // nie fertig verbunden
      env.DB.prepare('DELETE FROM pk_challenge WHERE exp < ?').bind(now),
      env.DB.prepare('DELETE FROM sync_alias WHERE until < ? OR new NOT IN (SELECT id FROM sync)').bind(now),
    ]);
  },
};
