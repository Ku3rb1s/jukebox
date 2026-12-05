/* Jukebox – Übersicht aller Spiele. Die Spiele stehen in apps.json (neues Spiel = neuer Eintrag). */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Farbthemen wie in Musik-Bingo und Needle Drop (gleiche Namen → gleiche Einstellung überall)
const THEMES = [['graphit', 'Graphit', '#3a4252', '#1f3a32'], ['ozean', 'Ozean', '#0b4f75', '#0d6e66'], ['wald', 'Wald', '#1d5a3a', '#4c5b1a'],
  ['abend', 'Abend', '#7a2e1c', '#7d1f4a'], ['lila', 'Lila', '#4a22a0', '#8a1458'], ['oled', 'OLED', '#000', '#000']];
const TAGS = { group: 'Gruppe', solo: 'Allein', lobby: 'Lobby per QR-Code', daily: 'Tägliche Challenge', spotify: 'mit Spotify', nologin: 'ohne Anmeldung' };

const store = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

/* ---------- Design: für alle Spiele gemeinsam ---------- */
// mq.theme zuerst: schreiben Jukebox UND Spiele, ist also immer der neueste Stand (hub.theme nur die Jukebox)
let theme = store.get('mq.theme') || store.get('hub.theme') || store.get('mb_settings')?.theme || 'graphit';
function applyTheme() {
  if (!THEMES.some(t => t[0] === theme)) theme = 'graphit';
  document.documentElement.dataset.theme = theme;
  $('meta[name=theme-color]').content = { graphit: '#0c0c0f', lila: '#0d0a1a', ozean: '#05111a', abend: '#130a0b', wald: '#08110c', oled: '#000000' }[theme];
  $('#themeRow').innerHTML = THEMES.map(([id, name, a, b]) =>
    `<button class="theme-pick ${theme === id ? 'on' : ''}" data-theme-pick="${id}"><i style="background:linear-gradient(135deg,${a},${b})"></i>${tx(name)}</button>`).join('');
}
function setTheme(t) {
  theme = t;
  store.set('hub.theme', t);
  store.set('mq.theme', t);                                        // Needle Drop
  // Musik-Bingo: ergänzt fehlende Einstellungen selbst mit Standardwerten – ein Objekt nur mit theme ist darum unbedenklich
  const mb = store.get('mb_settings');
  store.set('mb_settings', { ...(mb && typeof mb === 'object' ? mb : {}), theme: t });
  applyTheme();
}

/* ---------- Dein Stand je Spiel (aus dem Speicher der Spiele, gleiche Adresse jukeboxquiz.de) ---------- */
const dayOf = tz => new Date().toLocaleDateString('sv-SE', tz ? { timeZone: tz } : {});   // „2026-11-07“
const prevDay = d => new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10);
function streakOf(has, d) { if (!has(d)) d = prevDay(d); let n = 0; while (has(d)) { n++; d = prevDay(d); } return n; }
const stat = (cls, txt) => `<span class="stat ${cls}">${esc(txt)}</span>`;
const daily = (done, streak) => (done ? stat('ok', '✓ ' + tx('Tägliche Challenge erledigt')) : stat('todo', '📅 ' + tx('Tägliche Challenge offen')))
  + (streak ? stat('', '🔥 ' + tx('Serie {n}', { n: streak })) : '');
// Tägliche Challenge je Spiel: heute erledigt? und Serie
const DAILY = {
  // Needle Drop: Tageswechsel nach deutscher Zeit, nachgespielte Tage (late) zählen nicht zur Serie
  'needle-drop': () => {
    const L = store.get('mq.daily') || {}, t = dayOf('Europe/Berlin');
    return { done: !!L[t], streak: streakOf(d => L[d] && !L[d].late, t) };
  },
  // Gold Record: Tageswechsel nach Gerätezeit, Serie aus dailyLog
  'gold-record': () => {
    const dl = store.get('gr.dailyLog') || {}, t = dayOf();
    return { done: !!store.get('gr.daily.' + t), streak: streakOf(d => d in dl, t) };
  },
  // Hit or Miss: Tageswechsel nach deutscher Zeit, Serie aus dailyLog. Schon begonnen (Eintrag ohne „done“) zählt als gespielt –
  // nachholen am selben Tag geht dort nicht mehr (nur noch außer Wertung)
  'hit-or-miss': () => {
    const hl = store.get('hom.dailyLog') || {}, t = dayOf('Europe/Berlin');
    return { done: !!store.get('hom.daily.' + t), streak: streakOf(d => d in hl, t) };
  },
};
function dailyOf(id) { try { return DAILY[id]?.() || null; } catch { return null; } }
const STATUS = {
  'needle-drop': () => { const d = dailyOf('needle-drop'); return d ? daily(d.done, d.streak) : ''; },
  'hit-or-miss': () => { const d = dailyOf('hit-or-miss'); return d ? daily(d.done, d.streak) : ''; },
  'gold-record': () => {
    // Wie oft Diamant (15/15) – Startwert aus früheren Runden + alle Geräte (wie in Gold Record und der Bestenliste)
    const d = dailyOf('gold-record'), start = store.get('gr.diaStart') || {}, all = Sync.view('gr.diamonds', store.get('gr.diamonds')) || {};
    const dia = ['easy', 'normal', 'hard'].reduce((n, k) => n + (+start[k] || 0) + (+all[k] || 0), 0);
    return (d ? daily(d.done, d.streak) : '') + (dia ? stat('', '💎 ' + tx('Diamant: {n}×', { n: dia })) : '');
  },
  // On Tour: Stationen mit mindestens 1 Stern (feste Reihenfolge, darum = offene Station − 1) und Sterne gesamt
  'on-tour': () => {
    const s = store.get('ot.stars') || {}, ON_TOUR_STATIONS = 24;   // Zahl der Stationen in On-Tour/js/stations.js
    const v = Object.entries(s).filter(([k]) => !k.startsWith('zugabe-')).map(([, n]) => +n || 0),   // ohne Bonus-Stationen
      done = v.filter(n => n >= 1).length, stars = v.reduce((a, b) => a + b, 0);
    return stars ? stat('', '🗺️ ' + tx('Station {n} von {m}', { n: Math.min(done + 1, ON_TOUR_STATIONS), m: ON_TOUR_STATIONS })) + stat('', '⭐ ' + stars) : '';
  },
  // Piano Rain: Sterne gesamt und Übungs-Serie (Tage mit mindestens einer Minute Üben, deutsche Zeit wie im Spiel)
  'piano-rain': () => {
    const st = Sync.view('pr.stars', store.get('pr.stars')) || {}, days = Sync.view('pr.days', store.get('pr.days')) || {};
    const stars = Object.values(st).reduce((a, n) => a + (+n || 0), 0), streak = streakOf(d => (days[d] || 0) >= 60, dayOf('Europe/Berlin'));
    return (streak ? stat('', '🔥 ' + tx('Serie {n}', { n: streak })) : '') + (stars ? stat('', '⭐ ' + stars) : '');
  },
  'older-or-newer': () => {
    const st = Sync.view('oon.stats', store.get('oon.stats'));
    return st?.best ? stat('', '🏆 ' + tx('Rekord: {n} in Folge', { n: st.best })) : '';
  },
};
function statusOf(id) { try { return STATUS[id]?.() || ''; } catch { return ''; } }

/* ---------- Spiele ---------- */
let DATA = null;
async function load() {
  try { DATA = await (await fetch('apps.json?v=' + Date.now().toString(36).slice(0, 5))).json(); }
  catch { $('#apps').innerHTML = `<p class="hub-foot">${tx('Die Spieleliste konnte nicht geladen werden.')}</p>`; return; }
  DATA.apps = DATA.apps.filter(a => !a.hidden);   // „hidden“: vorübergehend ausgeblendet (z. B. Piano Rain) – Web und App
  DATA.base = DATA.apps.map(a => a.id);           // Reihenfolge aus apps.json (für „Zurücksetzen“ und neue Spiele)
  render();
}
/* Eigene Reihenfolge der Spiele (hub.order, in der App einstellbar, wird abgeglichen). Neue Spiele, die noch nicht
   in der Liste stehen, kommen an ihren Platz aus apps.json (hinter das Spiel, das dort davor steht). */
function sortApps() {
  const order = store.get('hub.order');
  if (!Array.isArray(order) || !order.length) { DATA.apps.sort((a, b) => DATA.base.indexOf(a.id) - DATA.base.indexOf(b.id)); return; }
  const ids = order.filter(id => DATA.base.includes(id));
  DATA.base.forEach((id, i) => { if (!ids.includes(id)) { const prev = DATA.base.slice(0, i).reverse().find(p => ids.includes(p)); ids.splice(prev ? ids.indexOf(prev) + 1 : 0, 0, id); } });
  DATA.apps.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}
/** Reihenfolge setzen (App: Einstellungen → Reihenfolge); null = wie in apps.json */
function setAppOrder(ids) {
  store.set('hub.order', Array.isArray(ids) ? ids : []);   // leer = wie in apps.json (leer statt löschen, damit es sich auch auf andere Geräte überträgt)
  render();
}
function render() {
  if (!DATA) return;
  sortApps();
  const pick = o => (o && (o[LANG] || o.de)) || '';
  document.title = DATA.title;
  $('#hubTitle').textContent = DATA.title;
  $('#apps').innerHTML = DATA.apps.map(a => `
    <a class="app glass" href="${esc(a.url)}" style="--c:${esc(a.color || '#888')}">
      <img class="app-ic" src="${esc(a.icon)}" alt="" fetchpriority="high">
      <div class="app-body">
        <h2>${esc(a.name)}</h2>
        <p>${esc(pick(a.desc))}</p>
        <div class="app-tags">${(a.tags || []).map(t => `<span class="pill">${esc(tx(TAGS[t] || t))}</span>`).join('')}</div>
        ${(st => st ? `<div class="app-stat">${st}</div>` : '')(statusOf(a.id))}
      </div>
      <span class="app-go"><svg class="ic"><use href="#i-play"/></svg><span>${tx('Spielen')}</span></span>
    </a>`).join('');
  renderToday();
  AdventCal.renderCard();   // Adventskalender (js/advent.js), nur 25.11.–6.1.
  renderProfile();
  board()?.refresh();
}
const board = () => typeof Board !== 'undefined' ? Board : null;   // js/leaderboard.js (wird nach dieser Datei geladen)
/** Oben: welche Tages-Challenges heute noch offen sind (Knöpfe führen direkt ins Spiel) */
function renderToday() {
  const games = DATA.apps.map(a => ({ a, d: dailyOf(a.id) })).filter(x => x.d);
  const open = games.filter(x => !x.d.done), box = $('#today');
  if (!games.length) return box.classList.add('hidden');
  box.classList.remove('hidden');
  box.classList.toggle('all', !open.length);
  box.innerHTML = open.length
    ? `<span class="today-h">📅 ${tx('Heute noch offen:')}</span>` + open.map(({ a, d }) =>
      `<a class="today-go" href="${esc(a.url + (a.url.includes('?') ? '&' : '?') + 'daily=1')}" style="--c:${esc(a.color || '#888')}"><img src="${esc(a.icon)}" alt="">${esc(a.name)}${d.streak ? ` <small>🔥 ${d.streak}</small>` : ''}</a>`).join('')
    : `<span class="today-h">✓ ${tx('Alle Tages-Challenges erledigt – morgen gibt es neue.')}</span>`;
}

/* ---------- Einstellungen ---------- */
const sheet = $('#sheet');
/* ---------- Spielerprofil (gilt in allen Spielen) ---------- */
function renderProfile() {
  const p = Profile.get();
  $('#profEmoji').textContent = p.emoji;
  if (document.activeElement !== $('#profName')) $('#profName').value = p.name;
  $('#profName').placeholder = tx('Dein Name');
  // Wer schon gespielt hat (oder einen Namen hat), braucht die Erklärung oben nicht mehr: dann nur Begrüßung + „Heute noch offen“.
  // Beim ersten Besuch bleibt die Einleitung, damit man versteht, worum es geht.
  const back = !!p.name || ['mq.stats', 'mq.daily', 'gr.stats', 'oon.stats', 'hom.stats', 'ot.stars', 'pr.stars'].some(k => store.get(k));
  $('.hub-hero').classList.toggle('back', back);
  $('#hi').classList.toggle('hidden', !back);
  $('#hi').textContent = p.name ? tx('Hallo {n}!', { n: p.emoji + ' ' + p.name }) : tx('Schön, dass du da bist!');
  $('#hello').textContent = back ? tx('Wähle ein Spiel') : p.name ? tx('Hallo {n}! Wähle ein Spiel', { n: p.emoji + ' ' + p.name }) : tx('Wähle ein Spiel');
}
$('#profEmoji').onclick = () => Profile.pick(() => { renderProfile(); board()?.profileChanged(); });   // Auswahl-Fenster (js/profile.js)
$('#profName').oninput = () => { Profile.set({ name: $('#profName').value }); renderProfile(); board()?.profileChanged(); };
$('#profName').onkeydown = e => { if (e.key === 'Enter') $('#profName').blur(); };

$('#btnSettings').onclick = () => openSheet();
$('#btnBoard').onclick = () => board()?.open();
sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });
$('#langSel').onchange = e => setLang(e.target.value);
$('#themeRow').onclick = e => { const b = e.target.closest('[data-theme-pick]'); if (b) setTheme(b.dataset.themePick); };
// Töne und Vibration gelten für alle Spiele (Prefs in js/profile.js, Schlüssel jb.sfx / jb.vib) – die Spiele haben dafür keine eigenen Schalter mehr
function renderPrefs() {
  $('#setSfx').checked = Prefs.sfx; $('#setVib').checked = Prefs.vib;
  $('#rowVib').classList.toggle('hidden', !('vibrate' in navigator));   // iPhone-Safari kann nicht vibrieren (die iOS-App schon)
}
$('#setSfx').onchange = e => Prefs.set('sfx', e.target.checked);
$('#setVib').onchange = e => { Prefs.set('vib', e.target.checked); if (e.target.checked) try { navigator.vibrate?.(60); } catch {} };
self.liveLang = () => { render(); applyTheme(); renderProfile(); renderSync(); if ($('#advSheet').open) AdventCal.render(); };

/* ---------- Auf allen Geräten: persönlicher Code (js/sync.js) ---------- */
const SYNC_LINK = c => 'https://jukeboxquiz.de/jukebox/#code=' + c;
let syncPending = '', syncMsg = '';
const ICON = n => `<svg class="ic"><use href="#i-${n}"/></svg>`;
function syncAgo(t) {
  if (!t) return tx('noch nicht abgeglichen');
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return tx('gerade eben abgeglichen');
  if (m < 60) return tx('vor {n} Min. abgeglichen', { n: m });
  if (m < 60 * 24) return tx('vor {n} Std. abgeglichen', { n: Math.round(m / 60) });
  return tx('abgeglichen am {d}', { d: new Date(t).toLocaleDateString(LANG) });
}
function syncLine(s) {
  if (s.err === 'offline') return '⚠️ ' + tx('Offline – wird nachgeholt');
  if (s.err === 'gone') return '⚠️ ' + tx('Dieser Code gilt nicht mehr – gelöscht oder gewechselt');
  if (s.err) return '⚠️ ' + tx('Abgleich gerade nicht möglich');
  return '✓ ' + syncAgo(s.last);
}
/** Gefährliche Knöpfe: erst beim zweiten Antippen ausführen */
function arm(btn, label, fn) {
  btn.onclick = () => {
    if (btn.dataset.armed) { delete btn.dataset.armed; return fn(); }
    btn.dataset.armed = '1'; const old = btn.querySelector('.lbl').textContent; btn.querySelector('.lbl').textContent = label;
    setTimeout(() => { if (btn.isConnected && btn.dataset.armed) { delete btn.dataset.armed; btn.querySelector('.lbl').textContent = old; } }, 4000);
  };
}
/* ---------- Passkeys (freiwillig): Logik in js/passkey.js, hier nur die Anzeige im Fenster „Dein Code“ ---------- */
let pkKeys = [];       // Passkeys dieses Codes (zuletzt geladen) – damit derselbe Schlüsselbund keinen zweiten bekommt
let pkFor = null;      // für welchen Code pkKeys geladen sind (null = beim nächsten Zeichnen laden)
let codeShown = false; // Code und QR-Code nur nach Tipp zeigen (jeder, der aufs Display schaut, könnte ihn sonst abfotografieren)
let moreOpen = false;  // „Weitere Optionen“ aufgeklappt
Passkey.ready.then(() => { if (!Passkey.ok) renderSync(); });
const PK_DONE = () => tx('Mit Passkey gesichert. Auf einem neuen Gerät: „Dein Code“ → „Mit Passkey anmelden“.');
async function pkLoad(code) {
  pkFor = code;
  try { pkKeys = await Passkey.list(code); } catch { pkKeys = []; return; }
  if (Sync.status().code !== code) return;
  if (pkKeys.some(k => !k.pending) && !codeSaved(code)) markSaved(code);   // Passkey vorhanden = Code gesichert
  if (syncSheet.open) renderSync();
}

function renderSync() {
  const s = Sync.status(), box = $('#syncBox');
  const unsaved = s.connected && !codeSaved(s.code);
  // Startseite: Ohne Code eine Einladung (große Karte). Mit Code nur eine unauffällige Zeile – der Code selbst steht nicht
  // mehr offen da. Die Karte kommt nur zurück, wenn etwas zu tun ist (Code nicht gesichert, Abgleich klappt nicht).
  // Beide öffnen das Fenster „Dein Code“, ebenso die Zeile in den Einstellungen.
  const problem = s.connected && !!s.err, big = !s.connected || unsaved || problem;
  const title = s.connected ? tx('Dein Code') : tx('Auf anderen Geräten weiterspielen');
  const sub = unsaved ? '⚠️ ' + tx('Code noch nicht gesichert – jetzt sichern') : problem ? syncLine(s)
    : tx('Rekorde, Serien und Profil mit einem Code mitnehmen – ohne E-Mail und Passwort');
  $('#syncCta').innerHTML = `<span class="sc-ic">${ICON('cloud')}</span><span class="grow"><b>${esc(title)}</b><span class="sub">${esc(sub)}</span></span>${ICON('chev')}`;
  $('#syncCta').classList.toggle('hidden', !big);
  $('#syncCta').classList.toggle('on', s.connected);
  $('#syncCta').classList.toggle('warn', unsaved || problem);
  $('#syncMini').classList.toggle('hidden', big);
  $('#syncMini').innerHTML = `${ICON('cloud')} ${tx('Auf deinen Geräten abgeglichen')} · <button type="button" class="hub-link">${tx('Dein Code')}</button>`;
  $('#syncMini').querySelector('button').onclick = () => openSync();
  $('#syncRowTitle').textContent = s.connected ? tx('Dein Code') : tx('Auf anderen Geräten weiterspielen');
  $('#syncRowSub').textContent = unsaved ? '⚠️ ' + tx('Noch nicht gesichert') : s.connected ? '✓ ' + tx('Auf deinen Geräten abgeglichen') : tx('Mit einem Code – ohne E-Mail und Passwort');   // den Code selbst nur im Fenster „Dein Code“
  $('#syncRowIc').style.background = unsaved ? 'linear-gradient(135deg,#f59e0b,#ef4444)' : s.connected ? 'linear-gradient(135deg,#10b981,#0ea5e9)' : 'linear-gradient(135deg,#ff4f86,#fbbf24)';
  // Meldung (nach einer Aktion) oben, damit man sie sieht
  if (!s.connected && Sync.wasRemoved?.()) { syncMsg ||= tx('Dieses Gerät wurde auf einem anderen Gerät abgemeldet. Deine Daten bleiben hier.'); self.jbWasRemoved = true; }   // auch für „Dein Code“ in der App (die Markierung ist hier schon gelesen)
  const msg = syncMsg ? `<div class="sync-msg-box" role="status">${esc(syncMsg)}</div>` : '';
  $('#syncFoot').innerHTML = '';
  $('#syncIntro').innerHTML = s.connected ? '' : `<b>${tx('Spiel auf Handy, Tablet und Computer mit denselben Rekorden weiter.')}</b>${tx('Kein Konto, keine E-Mail, kein Passwort.')}`;
  if (!s.connected) {
    // Passkey zuerst: wer schon einen Code mit Passkey hat, meldet sich mit Face ID an, ohne den Code abzutippen
    const pkFirst = Passkey.ok ? `<div class="group icons"><button class="cell tap" id="pkLogin"><span class="cell-ic" style="background:linear-gradient(135deg,#10b981,#0ea5e9)">${ICON('key')}</span>
          <span class="grow"><span class="lbl">${tx('Mit Passkey anmelden')}</span><span class="sub">${tx('Wenn du deinen Code schon mit einem Passkey gesichert hast')}</span></span>${ICON('chev')}</button></div>` : '';
    box.innerHTML = msg + pkFirst + `
      <div class="group icons"><button class="cell tap" id="syncNew"><span class="cell-ic" style="background:linear-gradient(135deg,#ff4f86,#fbbf24)">${ICON('plus')}</span>
        <span class="grow">${tx('Neuen Code erstellen')}<span class="sub">${tx('Wenn du noch keinen hast')}</span></span>${ICON('chev')}</button></div>
      <div class="group-h">${tx('Schon einen Code?')}</div>
      <div class="group icons">
        <div class="cell sync-join"><span class="cell-ic" style="background:#0ea5e9">${ICON('key')}</span>
          <input id="syncInput" class="bare" placeholder="${tx('Code eingeben')}" aria-label="${tx('Code eingeben')}" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="16" enterkeyhint="go" value="${esc(syncPending)}">
          <button class="sync-go" id="syncJoin">${tx('Verbinden')}</button></div></div>`;
    if ($('#syncSheet')?.open) syncMsg = '';   // Meldung erst verbrauchen, wenn das Fenster sie gezeigt hat
    $('#syncNew').onclick = async () => {
      $('#syncNew').disabled = true; syncMsg = '';
      try { await Sync.create(); syncMsg = Passkey.ok ? tx('Dein Code ist fertig. Sichere ihn am besten mit einem Passkey – dann meldest du dich auf neuen Geräten einfach mit Face ID oder Fingerabdruck an.') : tx('Dein Code ist fertig. Sichere ihn jetzt, z. B. als Bild – ohne ihn kommst du auf einem neuen Gerät nicht mehr an deine Daten.'); }
      catch (e) { syncMsg = e.message === 'limit' ? tx('Heute wurden über diesen Internetanschluss schon 3 Codes erstellt. Morgen geht es wieder – oder verbinde dich mit einem vorhandenen Code.') : tx('Keine Verbindung – versuch es gleich nochmal.'); }
      renderSync();
    };
    const join = async () => {
      const v = $('#syncInput').value;
      if (!Sync.normCode(v)) { syncMsg = tx('Der Code hat 12 Zeichen, z. B. K7QM-2XD9-HF4P.'); syncPending = v; return renderSync(); }
      $('#syncJoin').disabled = true; $('#syncJoin').textContent = '…';
      try { await Sync.join(v); markSaved(Sync.status().code); syncPending = ''; syncMsg = ''; renderProfile(); applyTheme(); }   // eingetippt → hat ihn ja
      catch (e) { syncPending = v; syncMsg = e.message === 'unknown' ? tx('Diesen Code gibt es nicht (mehr). Vertippt?') : tx('Keine Verbindung – versuch es gleich nochmal.'); }
      renderSync();
    };
    $('#syncJoin').onclick = join;
    if ($('#pkLogin')) $('#pkLogin').onclick = async () => {
      $('#pkLogin').disabled = true; syncMsg = '';
      try {
        const code = await Passkey.login();
        try { await Sync.join(code); } catch (e) { throw e.message === 'unknown' ? Object.assign(new Error('gone'), { code: 'gone' }) : e; }
        markSaved(Sync.status().code); syncMsg = tx('Mit Passkey angemeldet.'); renderProfile(); applyTheme();
      } catch (e) { syncMsg = Passkey.message(e); }
      renderSync();
    };
    $('#syncInput').onkeydown = e => { if (e.key === 'Enter') join(); };
    return;
  }
  const row = (id, ic, bg, lbl, sub = '', chev = true, cls = '', attrs = '') => `<button class="cell tap${cls}" id="${id}" ${attrs}><span class="cell-ic" style="background:${bg}">${ICON(ic)}</span>
    <span class="grow"><span class="lbl">${lbl}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</span>${chev ? ICON('chev') : ''}</button>`;
  const PK_BG = 'linear-gradient(135deg,#10b981,#0ea5e9)';
  if (Passkey.ok && pkFor !== s.code) pkLoad(s.code);
  const keys = Passkey.ok && pkFor === s.code ? pkKeys : [], done = keys.filter(k => !k.pending), pending = keys.find(k => k.pending);
  // Passkey-Zeile: sichern → (Safari) jetzt bestätigen → gesichert
  const pkRow = !Passkey.ok ? ''
    : pending ? row('pkConfirm', 'key', 'linear-gradient(135deg,#f59e0b,#ef4444)', tx('Jetzt bestätigen'), tx('Noch einmal mit Face ID oder Fingerabdruck – dann ist dein Code mit dem Passkey gesichert'), true, '', `data-cred="${esc(pending.cred)}"`)
    : done.length ? `<div class="cell"><span class="cell-ic" style="background:${PK_BG}">${ICON('key')}</span><span class="grow">✓ ${tx('Mit Passkey gesichert')}<span class="sub">${esc([...new Set(done.map(k => k.label))].join(', '))}</span></span></div>`
    : row('pkAdd', 'key', PK_BG, tx('Mit Passkey sichern'), tx('Mit Face ID oder Fingerabdruck – auf neuen Geräten einfach anmelden'));
  box.innerHTML = msg + `
    <div class="group sync-card">
      <div class="cell sync-code"><div class="grow"><span class="sub">${tx('Dein Code')}</span>
        <div class="code${codeShown ? '' : ' masked'}" data-no-tx>${codeShown ? esc(s.code) : '••••-••••-••••'}</div>
        <span class="sub" id="syncState">${esc(syncLine(s))}</span>
        <button class="sync-reveal" id="syncReveal" aria-expanded="${codeShown}">${ICON(codeShown ? 'eye-off' : 'eye')}${codeShown ? tx('Verbergen') : tx('Code anzeigen')}</button></div>
        ${codeShown ? `<div class="sync-qr" id="syncQr" aria-label="${tx('QR-Code zum Scannen')}"></div>` : ''}</div>
    </div>
    ${codeShown ? `<div class="group-f">${tx('Auf dem anderen Gerät die Jukebox öffnen und den Code eingeben – oder den QR-Code scannen.')}</div>` : ''}
    <div class="group-h${unsaved ? ' warn' : ''}">${unsaved ? '⚠️ ' + tx('Noch nicht gesichert') : tx('Sichern')}</div>
    <div class="group icons">
      ${pkRow}
      ${row('syncImg', 'image', 'linear-gradient(135deg,#f59e0b,#ef4444)', tx('Als Bild speichern'), '', false)}
      ${row('syncCopy', 'copy', '#6366f1', tx('Code kopieren'), '', false)}
    </div>
    ${unsaved ? `<div class="group-f">${tx('Ohne ihn kommst du auf einem neuen Gerät nicht mehr an deine Daten. Wir können ihn nicht wiederherstellen.')}</div>` : ''}
    <div class="group-h">${tx('Geräte mit diesem Code')}</div>
    <div class="group icons">${Sync.devices().map(d => `<div class="cell"><span class="cell-ic" style="background:${d.me ? 'linear-gradient(135deg,#10b981,#0ea5e9)' : 'rgba(127,127,127,.35)'}">${ICON('cloud')}</span>
        <span class="grow">${esc(d.name)}${d.me ? ' · ' + tx('dieses Gerät') : ''}<span class="sub">${esc(seenText(d.seen))}</span></span>
        ${d.me ? '' : `<button class="sync-go dev-del" data-dev="${esc(d.id)}"><span class="lbl">${tx('Abmelden')}</span></button>`}</div>`).join('')}</div>
    <div class="group-f">${tx('Abgemeldete Geräte trennen sich beim nächsten Öffnen. Wer deinen Code kennt, kann sich aber wieder verbinden – dann hilft nur ein neuer Code.')}</div>
    <details class="sync-more" id="syncMore"${moreOpen ? ' open' : ''}><summary>${tx('Weitere Optionen')}</summary>
      <div class="group icons">
        ${row('syncNowBtn', 'refresh', '#10b981', tx('Jetzt abgleichen'), '', false)}
        ${navigator.share ? row('syncShare', 'share', '#0ea5e9', tx('An mich senden'), '', false) : ''}
        ${done.length ? row('pkAdd', 'key', PK_BG, tx('Weiteren Passkey hinzufügen'), tx('Nur nötig für Geräte, die deine Passkeys nicht kennen (z. B. Android oder Windows)'), false) : ''}
        ${done.map(k => `<div class="cell"><span class="cell-ic" style="background:rgba(255,255,255,.12)">${ICON('key')}</span>
          <span class="grow">${tx('Passkey')} · ${esc(k.label)}<span class="sub">${esc(new Date(k.created).toLocaleDateString(LANG))}</span></span>
          <button class="sync-go pk-del" data-cred="${esc(k.cred)}"><span class="lbl">${tx('Entfernen')}</span></button></div>`).join('')}
        ${row('syncChange', 'refresh', '#f59e0b', tx('Code wechseln'), tx('Neuer Code, der alte gilt nicht mehr – andere Geräte werden getrennt'), false)}
        ${row('syncLeave', 'unlink', '#6b7280', tx('Dieses Gerät trennen'), tx('Deine Daten bleiben hier und beim Code'), false)}
        ${row('syncWipe', 'trash', '#ef4444', tx('Code löschen'), tx('Löscht die gespeicherten Daten beim Server – auf den Geräten bleibt alles'), false, ' danger')}
      </div>
      <div class="group-f">${tx('Deine Daten sind mit dem Code verschlüsselt – ohne ihn kann sie niemand lesen, auch wir nicht.')}</div>
    </details>`;
  if ($('#syncSheet')?.open) syncMsg = '';
  $('#syncMore').ontoggle = () => { moreOpen = $('#syncMore').open; };
  $('#syncCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(s.code); markSaved(s.code); $('#syncCopy .lbl').textContent = '✓ ' + tx('Kopiert'); } catch { $('#syncCopy .lbl').textContent = s.code; }
  };
  $('#syncImg').onclick = async () => {
    const lbl = $('#syncImg .lbl'), old = lbl.textContent;
    lbl.textContent = tx('Wird erstellt …');
    try { if (await saveCodeImage(s.code)) { markSaved(s.code); return renderSync(); } }
    catch { syncMsg = tx('Das Bild konnte nicht erstellt werden. Kopiere den Code stattdessen.'); return renderSync(); }
    lbl.textContent = old;
  };
  if ($('#syncShare')) $('#syncShare').onclick = async () => {
    try {
      await navigator.share({ title: tx('Mein Jukebox-Code'), text: tx('Mein Jukebox-Code: {c}', { c: s.code }) + '\n' + SYNC_LINK(s.code) });
      markSaved(s.code); renderSync();
    } catch {}   // abgebrochen
  };
  $('#syncReveal').onclick = () => { codeShown = !codeShown; renderSync(); };
  if ($('#pkAdd')) $('#pkAdd').onclick = async () => {
    $('#pkAdd').disabled = true;
    try {
      const r = await Passkey.register(s.code, Profile.get(), done);
      if (r.pending) syncMsg = tx('Fast fertig: Tippe auf „Jetzt bestätigen“, damit dein Passkey den Code aufschließen kann.');
      else { markSaved(s.code); syncMsg = PK_DONE(); }
    } catch (e) { syncMsg = Passkey.message(e); }
    pkFor = null; renderSync();
  };
  if ($('#pkConfirm')) $('#pkConfirm').onclick = async () => {   // zweiter Schritt (Safari): eigener Tipp, sonst bricht Face ID ab
    $('#pkConfirm').disabled = true;
    try { await Passkey.complete(s.code, $('#pkConfirm').dataset.cred); markSaved(s.code); syncMsg = PK_DONE(); }
    catch (e) { syncMsg = e.code === 'cancelled' ? tx('Abgebrochen – tippe nochmal auf „Jetzt bestätigen“.') : Passkey.message(e); }
    pkFor = null; renderSync();
  };
  box.querySelectorAll('.pk-del').forEach(b => arm(b, tx('Nochmal tippen'), async () => {
    try { await Passkey.remove(s.code, b.dataset.cred); } catch (e) { syncMsg = Passkey.message(e); }
    pkFor = null; renderSync();
  }));
  box.querySelectorAll('.dev-del').forEach(b => arm(b, tx('Nochmal tippen'), async () => {
    const ok = await Sync.removeDevice(b.dataset.dev);
    syncMsg = ok ? tx('Abgemeldet. Das Gerät trennt sich beim nächsten Öffnen.') : tx('Keine Verbindung – versuch es gleich nochmal.');
    renderSync();
  }));
  $('#syncNowBtn').onclick = async () => { $('#syncState').textContent = tx('Gleiche ab …'); await Sync.syncNow(); renderSync(); };
  arm($('#syncLeave'), tx('Nochmal tippen zum Trennen'), () => { Sync.leave(); renderSync(); });
  arm($('#syncChange'), tx('Nochmal tippen zum Wechseln'), async () => {
    try {
      await Sync.changeCode(); codeShown = true; pkFor = null;
      syncMsg = tx('Neuer Code! Der alte gilt nicht mehr. Sichere den neuen jetzt – auch Passkeys bitte neu einrichten.');
    } catch { syncMsg = tx('Keine Verbindung – versuch es gleich nochmal.'); }
    renderSync();
  });
  arm($('#syncWipe'), tx('Nochmal tippen zum Löschen'), async () => {
    try { await Sync.wipe(); syncMsg = tx('Code gelöscht. Die Daten auf diesem Gerät bleiben.'); } catch { syncMsg = tx('Keine Verbindung – versuch es gleich nochmal.'); }
    renderSync();
  });
  // QR-Code mit Link (nur wenn der Code gezeigt wird): öffnet die Jukebox auf dem anderen Gerät mit eingetragenem Code
  if (codeShown) loadQr().then(qrcode => {
    const q = qrcode(0, 'M'); q.addData(SYNC_LINK(s.code)); q.make();
    if ($('#syncQr')) $('#syncQr').innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }).catch(() => { if ($('#syncQr')) $('#syncQr').remove(); });
}
/** „Zuletzt heute/gestern/am 3.12.“ für die Geräteliste */
function seenText(day) {
  if (!day) return '';
  const t = new Date().toISOString().slice(0, 10), y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  // Mittag Ortszeit (sonst westlich von UTC einen Tag früher)
  const noon = new Date(day + 'T12:00:00');
  return day === t ? tx('Zuletzt heute') : day === y ? tx('Zuletzt gestern') : tx('Zuletzt am {d}', { d: noon.toLocaleDateString(LANG) });
}
/* ---------- Code sichern ---------- */
// Gemerkt pro Gerät: dieser Code wurde gesichert (Bild, Teilen, Kopieren oder selbst eingetippt). Sonst erinnert die Startseite.
const codeSaved = code => store.get('hub.codeSaved') === code;
const markSaved = code => store.set('hub.codeSaved', code);
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
/** Bild mit Code und QR-Code (1080 × 1350) – teilen (Handy: „Bild sichern“) oder herunterladen. true = gespeichert/geteilt */
async function saveCodeImage(code) {
  const qrcode = await loadQr();
  const q = qrcode(0, 'M'); q.addData(SYNC_LINK(code)); q.make();
  try { await document.fonts.load('900 80px Outfit'); await document.fonts.load('600 40px Outfit'); } catch {}
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const bg = x.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1d1622'); bg.addColorStop(1, '#0c0c0f');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const glow = x.createRadialGradient(W / 2, 0, 0, W / 2, 0, 700); glow.addColorStop(0, 'rgba(245,158,11,.28)'); glow.addColorStop(1, 'rgba(245,158,11,0)');
  x.fillStyle = glow; x.fillRect(0, 0, W, H);
  x.textAlign = 'center'; x.fillStyle = '#fff';
  // Text, der zu breit ist, wird kleiner (Übersetzungen sind unterschiedlich lang)
  const fit = (t, font, size, y) => { do x.font = font.replace('#', size); while (x.measureText(t).width > W - 120 && --size > 16); x.fillText(t, W / 2, y); };
  try { x.drawImage(await loadImg('logo-small.svg?v=1'), W / 2 - 60, 70, 120, 120); } catch {}
  x.font = '900 72px Outfit, system-ui, sans-serif'; x.fillText('Jukebox', W / 2, 270);
  x.fillStyle = 'rgba(255,255,255,.7)'; fit(tx('Dein persönlicher Code'), '600 #px Outfit, system-ui, sans-serif', 40, 345);
  x.fillStyle = '#fde68a'; x.font = '800 92px ui-monospace, Consolas, Menlo, monospace';
  x.fillText(code, W / 2, 465);
  // QR-Code auf weißer Karte
  const n = q.getModuleCount(), size = 500, cell = Math.floor(size / (n + 4)), qs = cell * (n + 4), qx = (W - qs) / 2, qy = 530;
  x.fillStyle = '#fff'; x.beginPath();
  if (x.roundRect) x.roundRect(qx - 20, qy - 20, qs + 40, qs + 40, 36); else x.rect(qx - 20, qy - 20, qs + 40, qs + 40);
  x.fill();
  x.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) x.fillRect(qx + (c + 2) * cell, qy + (r + 2) * cell, cell, cell);
  x.fillStyle = 'rgba(255,255,255,.85)'; fit(tx('Auf einem neuen Gerät scannen oder in der Jukebox eingeben:'), '600 #px Outfit, system-ui, sans-serif', 36, qy + qs + 100);
  x.fillStyle = '#fff'; x.font = '800 40px Outfit, system-ui, sans-serif';
  x.fillText('jukeboxquiz.de/jukebox', W / 2, qy + qs + 152);
  x.fillStyle = 'rgba(255,255,255,.55)'; fit(tx('Halte den Code geheim – wer ihn hat, kann deine Spielstände lesen und ändern.'), '500 #px Outfit, system-ui, sans-serif', 30, H - 70);
  const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
  const file = new File([blob], 'jukebox-code.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: tx('Mein Jukebox-Code') }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }   // sonst: herunterladen
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jukebox-code.png';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return true;
}
let qrLib = null;
function loadQr() {
  return qrLib ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    // qrcode-generator 1.4.4 (MIT, Kazuhiko Arase) liegt in der Jukebox selbst – kein fremder Server, klappt auch offline
    s.src = 'js/qrcode.min.js?v=1';
    s.onload = () => res(window.qrcode); s.onerror = () => { qrLib = null; rej(new Error('qr')); };
    document.head.appendChild(s);
  });
}
const openSheet = () => { $('#langSel').innerHTML = langOptions(); applyTheme(); renderProfile(); renderPrefs(); renderSync(); sheet.showModal(); };
// Fenster „Dein Code“: vom Knopf unten auf der Startseite, aus den Einstellungen, aus der Bestenliste und über Links (#sync, #code=…)
const syncSheet = $('#syncSheet');
const openSync = () => { if (!syncSheet.open) { codeShown = false; moreOpen = false; pkFor = null; } renderSync(); if (!syncSheet.open) syncSheet.showModal(); };
syncSheet.addEventListener('close', () => { syncMsg = ''; });   // gezeigte Meldung beim Schließen vergessen
syncSheet.addEventListener('click', e => { if (e.target === syncSheet || e.target.closest('[data-close]')) syncSheet.close(); });
$('#syncCta').onclick = openSync;
$('#syncRow').onclick = openSync;
Sync.onStatus(() => { if (!$('#syncInput') || document.activeElement !== $('#syncInput')) renderSync(); board()?.refresh(); });
// Zurück aus einem Spiel (auch aus dem Zwischenspeicher des Browsers) oder anderer Tab: Stand neu zeigen
// Design und Sprache können in einem Spiel geändert worden sein (gleicher Speicher) – nachziehen
function syncLook() {
  const t = store.get('mq.theme') || store.get('hub.theme') || theme;
  if (t !== theme) { theme = t; applyTheme(); }
  const l = store.get('hub.lang') || store.get('mq.lang');
  if (l && l !== LANG && typeof setLang === 'function') setLang(l);
}
addEventListener('pageshow', e => { if (e.persisted) { syncLook(); render(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) { syncLook(); render(); } });
addEventListener('storage', e => { if (e.key && /^(mq|gr|oon|ot|hom|pr)\./.test(e.key)) render(); if (e.key && /\.(theme|lang)$/.test(e.key)) syncLook(); });
addEventListener('jukebox-sync', () => { render(); if ($('#advSheet').open) AdventCal.render(); renderProfile(); theme = store.get('mq.theme') || store.get('hub.theme') || theme; applyTheme(); });
// Link aus dem QR-Code: …/jukebox/#code=K7QM-2XD9-HF4P → Code eintragen (und aus der Adresszeile entfernen)
{
  const m = location.hash.match(/code=([A-Za-z0-9-]{12,16})/);
  // #bestenliste – oder mit Vorauswahl aus einem Spiel: #bestenliste=needle-drop/high/80s.normal
  const lb = location.hash.match(/^#bestenliste(?:=(.+))?$/);
  if (lb) { history.replaceState(null, '', location.pathname + location.search); setTimeout(() => board()?.open(decodeURIComponent(lb[1] || '')), 300); }
  if (location.hash === '#sync') { history.replaceState(null, '', location.pathname + location.search); setTimeout(() => $('#syncCta').click(), 300); }
  if (m) {
    history.replaceState(null, '', location.pathname + location.search);
    const s = Sync.status();
    if (!s.connected) { syncPending = m[1]; syncMsg = tx('Code übernommen – tippe auf „Verbinden“.'); setTimeout(() => $('#syncCta').click(), 300); }
    else if (s.code !== Sync.normCode(m[1])) { syncMsg = tx('Dieses Gerät ist schon mit einem anderen Code verbunden. Erst trennen, dann den neuen Code eingeben.'); setTimeout(() => $('#syncCta').click(), 300); }
  }
}
setInterval(() => { if ($('#syncState') && syncSheet.open) $('#syncState').textContent = syncLine(Sync.status()); }, 30000);

applyTheme();
renderProfile();
renderSync();
AdventCal.init();
AdventCal.renderCard();
load();
