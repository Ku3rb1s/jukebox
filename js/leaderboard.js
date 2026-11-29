/* Jukebox – Bestenliste (Server: worker/sync.js, Bereich /lb/). Eigenes Fenster, geöffnet über den Knopf oben (oder #bestenliste).
   Drei Wertungen:
   - Tages-Challenge: Needle Drop, Gold Record und Hit or Miss, heute bzw. diese Woche
   - Highscores: Allzeit-Rekorde aus Older or Newer, Gold Record und Hit or Miss (nur Songauswahl „Alle“, je Stufe/Modus – sonst nicht vergleichbar),
     dazu On Tour: Sterne gesamt (Haupt-Tour bzw. alle Touren)
   - Serien: laufende Serie der Tages-Challenge (Needle Drop, Gold Record, Hit or Miss)
   - Anschauen kann jeder. Mitmachen ist freiwillig und braucht einen Code („Auf allen Geräten“) – fehlt er, wird er beim
     Mitmachen automatisch erstellt. Der Code ist das Konto, ohne E-Mail und Passwort.
   - Erst beim Mitmachen gehen Name, Emoji und Ergebnisse an den Server – und sind öffentlich.
   - Ergebnisse werden eingetragen, wenn die Jukebox geöffnet wird (aus dem Speicher der Spiele, wie die Karten).
   - Austreten oder „Code löschen“ entfernt Name und alle Werte beim Server. */
const Board = (() => {
  const API = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && store.get('hub.lbApi')) || 'https://jukebox-sync.ku3rb1s.workers.dev/lb/';
  const sheet = $('#lbSheet');

  /* ---------- Was aus den Spielen gelesen wird ---------- */
  // Tages-Challenge: Ergebnisse von heute und gestern (am Tag selbst gespielt, nicht nachgespielt)
  const DAILY_RESULTS = {
    'needle-drop': () => {
      const L = store.get('mq.daily') || {}, t = dayOf('Europe/Berlin');
      return [t, prevDay(t)].filter(d => L[d] && !L[d].late && Number.isInteger(L[d].score)).map(d => ({ day: d, score: L[d].score }));
    },
    'gold-record': () => {
      const t = dayOf();
      return [t, prevDay(t)].map(d => [d, store.get('gr.daily.' + d)]).filter(([, r]) => r?.done && !r.late && Number.isInteger(r.final))
        .map(([d, r]) => ({ day: d, score: r.final }));
    },
    'hit-or-miss': () => {
      const t = dayOf('Europe/Berlin');
      return [t, prevDay(t)].map(d => [d, store.get('hom.daily.' + d)]).filter(([, r]) => r?.done && !r.late && Number.isInteger(r.score))
        .map(([d, r]) => ({ day: d, score: r.score }));
    },
  };
  const todayOf = g => g === 'needle-drop' || g === 'hit-or-miss' ? dayOf('Europe/Berlin') : dayOf();
  // Highscores: Kategorien je Spiel und woher der Rekord kommt
  const HIGH = {
    'older-or-newer': {
      opts: [['diff', { easy: 'Leicht', normal: 'Normal', hard: 'Schwer', pro: 'Profi' }], ['mode', { show: 'Mit Titel', blind: 'Nur hören' }]],
      key: c => `oon.best2.all.${c.diff}.${c.mode}`, cat: c => `${c.diff}.${c.mode}`,
      fmt: n => tx('{n} in Folge', { n: n.toLocaleString(LANG) }),
    },
    'gold-record': {
      opts: [['diff', { easy: 'Leicht', normal: 'Normal', hard: 'Schwer' }]],
      // Wie oft Diamant (15/15) – die höchste Stufe wäre bei fast allen 15 (gezählt in Gold Record: gr.diamonds + gr.diaStart)
      cat: c => 'dia.' + c.diff,
      fmt: n => '💎 ' + n.toLocaleString(LANG) + '×',
      hint: 'Gezählt wird, wie oft du Diamant (15/15) geholt hast – mit jeder Songauswahl.',
    },
    // On Tour: gesammelte Sterne – Haupt-Tour (mit Bonus-Stationen) oder alle Touren zusammen (mit Künstler-Touren)
    'on-tour': {
      opts: [['otcat', { main: 'Haupt-Tour', all: 'Alle Touren' }]],
      cat: c => c.otcat,
      fmt: n => '⭐ ' + n.toLocaleString(LANG),
      hint: 'Gezählt werden deine Sterne – in der Haupt-Tour mit Bonus-Stationen oder in allen Touren zusammen.',
    },
    // Needle Drop: Rekord je Kategorie und Stufe (Kategorien wie ND_CATS in shared/js/sync.js) – viele Kategorien → Auswahlliste
    'needle-drop': {
      opts: [['ndcat', { best: 'Bester Highscore (alle Kategorien)', '70s': '70er', '80s': '80er', '90s': '90er', '00s': '2000er', '10s': '2010er', '20s': '2020er', pop: 'Pop', rap: 'Hip-Hop & Rap',
        rnb: 'R&B', rock: 'Rock', edm: 'EDM', latin: 'Latin', derap: 'Deutschrap', depop: 'Deutsch-Pop', schlager: 'Schlager & Party',
        ndw: 'Neue Deutsche Welle', now: 'Aktuelle Hits', billion: 'Billionärs Club', tiktok: 'TikTok-Hits', film: 'Film & Serien', disney: 'Disney', esc: 'Eurovision' }],
        ['diff', { easy: 'Leicht', normal: 'Normal', hard: 'Schwer' }]],
      cat: c => c.ndcat === 'best' ? 'best' : `${c.ndcat}.${c.diff}.5`, def: { ndcat: 'best' },   // „.5“ = 5 Songs (Bestenliste seit 28.11.2026 neu)
      // „Bester Highscore“: Stufe spielt keine Rolle (Leiste ausblenden), dafür steht dabei, wo er geholt wurde
      only: (k, c) => k !== 'diff' || c.ndcat !== 'best',
      where: cat => { const [c, d] = cat.split('.'), o = Object.fromEntries(HIGH['needle-drop'].opts); return o.ndcat[c] ? tx(o.ndcat[c]) + ' · ' + tx(o.diff[d] || d) : ''; },
      hintFor: c => c.ndcat === 'best' ? 'Dein höchster Rekord aus allen Kategorien und Stufen – mit 5 Songs, Leiter „Klassisch“, Antwort „Suchen“ und Modus „Standard“.' : null,
      fmt: n => n.toLocaleString(LANG) + ' ' + tx('Pkt.'),
      hint: 'Gewertet wird dein Rekord mit 5 Songs, Leiter „Klassisch“, Antwort „Suchen“ und Modus „Standard“.',
    },
    'hit-or-miss': {
      opts: [['diff', { easy: 'Leicht', normal: 'Normal', hard: 'Schwer' }], ['hmode', { '60s': '60 Sekunden', sd: 'Sudden Death' }]],
      key: c => `hom.best.${c.hmode}.${c.diff}`, cat: c => `${c.hmode}.${c.diff}`,
      // 60 Sekunden: Punkte · Sudden Death: richtige Antworten in Folge
      fmt: n => highCombo('hit-or-miss').hmode === 'sd' ? tx('{n} in Folge', { n: n.toLocaleString(LANG) }) : n.toLocaleString(LANG) + ' ' + tx('Pkt.'),
    },
  };

  const VIEWS = {
    daily: { name: 'Tages-Challenge', icon: '📅', games: ['needle-drop', 'gold-record', 'hit-or-miss'] },
    high: { name: 'Highscores', icon: '🏆', games: ['needle-drop', 'older-or-newer', 'gold-record', 'hit-or-miss', 'on-tour'] },
    streak: { name: 'Serien', icon: '🔥', games: ['needle-drop', 'gold-record', 'hit-or-miss'] },
  };
  const MEDAL = ['🥇', '🥈', '🥉'];

  /* ---------- Auswahl (gemerkt) ---------- */
  const sel = Object.assign({ view: 'daily', daily: 'needle-drop', high: 'older-or-newer', streak: 'needle-drop', range: 'day', diff: {}, mode: 'show' }, store.get('hub.lbSel') || {});
  if (!VIEWS[sel.view]) sel.view = 'daily';
  for (const v in VIEWS) if (!VIEWS[v].games.includes(sel[v])) sel[v] = VIEWS[v].games[0];
  if (!sel.diff || typeof sel.diff !== 'object') sel.diff = {};
  const keep = () => store.set('hub.lbSel', sel);
  const highCombo = g => {
    const c = {};
    for (const [k, vals] of HIGH[g].opts) {
      const cur = k === 'diff' ? sel.diff[g] : sel[k];
      c[k] = vals[cur] ? cur : (vals.normal ? 'normal' : HIGH[g].def?.[k] || Object.keys(vals)[0]);
    }
    return c;
  };

  let data = null, busy = false, joining = false, msg = '', fresh = false, loadedAt = 0, loadedFor = '', nameTimer = 0, sentAt = 0;
  // Melden / Ausblenden: Einträge antippen → Aktionen. Ausgeblendete Spieler (pid) nur auf diesem Gerät gemerkt (hub.lbBlock).
  // actStep: null = Aktionen (melden/ausblenden), 'why' = Grund wählen. showHidden: ausgeblendete Spieler (abgeblendet) zeigen.
  // undoPid: zuletzt ausgeblendet – „Rückgängig“ in der Meldung
  let actFor = null, actStep = null, showHidden = false, undoPid = null;
  const REASONS = { insult: 'Beleidigend', inappropriate: 'Unpassend', spam: 'Werbung oder Spam', other: 'Anderer Grund' };
  const blocked = () => store.get('hub.lbBlock') || [];
  const block = pid => { const b = blocked(); if (!b.includes(pid)) store.set('hub.lbBlock', [...b, pid].slice(-200)); };
  const unblock = pid => store.set('hub.lbBlock', blocked().filter(x => x !== pid));
  async function report(pid, reason) {
    actFor = null; actStep = null; undoPid = null;
    try {
      const id = await myId(); await post('report', id ? { id, pid, reason } : { pid, reason });
      block(pid); msg = tx('Danke! Die Meldung ist angekommen – der Spieler ist für dich ausgeblendet.'); fresh = true;
    } catch (e) { msg = e.message === 'limit' ? tx('Heute wurden von hier schon viele Namen gemeldet. Bitte versuch es morgen wieder.') : tx('Die Bestenliste ist gerade nicht erreichbar.'); fresh = false; }
    draw();
  }
  const query = () => {
    const g = sel[sel.view];
    if (sel.view === 'high') return { game: g, kind: 'high', cat: HIGH[g].cat(highCombo(g)) };
    if (sel.view === 'streak') return { game: g, kind: 'streak' };
    return { game: g, range: sel.range };
  };

  /** Dieselbe Prüfsumme wie in sync.js – der Code selbst geht nie zum Server */
  let idCache = null;
  async function myId() {
    const s = Sync.status();
    if (!s.connected) return null;
    if (idCache?.code === s.code) return idCache.id;
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('jukebox-sync-id|' + s.code));
    const id = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    idCache = { code: s.code, id };
    return id;
  }
  async function post(path, body) {
    const r = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'http'), { status: r.status });
    return j;
  }
  // Lokal gemerkt (pro Code): mitgemacht? was schon gesendet wurde (sent: Tage, hs: Highscores, st: Serien)
  const blank = id => ({ id, on: false, sent: {}, hs: {}, st: {} });
  const mem = id => { const m = store.get('hub.lb'); return m && m.id === id ? { sent: {}, hs: {}, st: {}, ...m } : blank(id); };
  // Mitmachen ja/nein: lokal (hub.lb) und abgeglichen für alle Geräte (jb.lbOn) – danach meldet jedes Spiel selbst
  const remember = m => { store.set('hub.lb', m); store.set('jb.lbOn', !!m.on); };

  /** Alles Neue an den Server (Tagesergebnisse, höhere Rekorde, Serien) – dieselbe Funktion, die auch die Spiele
      nach jedem Abgleich aufrufen (js/sync.js, Sync.boardSend) */
  async function sendAll() { await Sync.boardSend(); sentAt = Date.now(); }

  let again = false;   // während des Ladens eine andere Auswahl getroffen → danach gleich neu laden
  async function load(force) {
    const q = query(), key = JSON.stringify(q);
    if (busy) { if (force || key !== loadedFor) again = true; return; }
    if (!force && data && key === loadedFor && Date.now() - loadedAt < 30000) return;
    busy = true;
    try {
      const id = await myId();
      let m = id ? mem(id) : null;
      if (id) await sendAll();                           // meldet nur, wenn mitgemacht wird
      let d = await post('list', id ? { id, ...q } : q);
      if (id && d.joined !== m.on) {                    // auf einem anderen Gerät mitgemacht/ausgetreten
        m = d.joined ? { ...m, on: true } : blank(id); remember(m);
        if (d.joined) { await sendAll(); d = await post('list', { id, ...q }); }
      }
      // Ergebnis gehört zu einer inzwischen abgewählten Auswahl → verwerfen (sonst stünde es unter dem neuen Reiter)
      if (key === JSON.stringify(query())) { data = d; loadedAt = Date.now(); loadedFor = key; if (!fresh) { msg = ''; undoPid = null; } }
      else again = true;
    } catch { if (loadedFor !== key) data = null; msg = tx('Die Bestenliste ist gerade nicht erreichbar.'); }
    busy = false;
    if (again) { again = false; return load(true); }
    draw();
  }

  /** Mitmachen – ohne Code wird zuerst einer erstellt (ein Schritt für alle) */
  async function join() {
    const name = ($('#lbName')?.value || '').trim(), p = Profile.get();
    if (name.length < 2) { msg = tx('Bitte gib einen Namen mit mindestens 2 Zeichen ein.'); return draw(); }
    if (name !== p.name) { Profile.set({ name }); renderProfile(); }
    joining = true; msg = ''; draw();
    let created = false;
    try {
      if (!Sync.status().connected) { await Sync.create(); created = true; }
      const id = await myId();
      await post('join', { id, name, emoji: p.emoji });
      remember({ ...mem(id), on: true });
      fresh = created;
      msg = created ? tx('Du bist dabei! Dafür wurde dir ein persönlicher Code erstellt. Sichere ihn, damit du auf anderen Geräten weiterspielen kannst.') : tx('Du bist dabei!');
    } catch (e) {
      msg = e.message === 'limit' ? tx('Heute wurden über diesen Internetanschluss schon 3 Codes erstellt. Morgen geht es wieder – oder verbinde dich mit einem vorhandenen Code.')
        : e.message === 'name' ? tx('Dieser Name geht leider nicht. Bitte nimm einen anderen.') : tx('Die Bestenliste ist gerade nicht erreichbar.');
    }
    joining = false;
    renderSync();
    await load(true);
  }
  async function leave() {
    const id = await myId();
    if (!id) return;
    try { await post('leave', { id }); remember(blank(id)); }
    catch { msg = tx('Die Bestenliste ist gerade nicht erreichbar.'); return draw(); }
    fresh = false;
    await load(true);
    msg = tx('Du bist ausgetreten. Name und Punkte sind gelöscht.'); draw();
  }
  /** Profil geändert (hier oder auf einem anderen Gerät): Name in der Bestenliste mitziehen */
  function profileChanged() {
    clearTimeout(nameTimer);
    nameTimer = setTimeout(async () => {
      const id = await myId(), p = Profile.get();
      if (!id || !mem(id).on || (p.name || '').trim().length < 2) return;
      try { await post('join', { id, name: p.name, emoji: p.emoji }); if (sheet.open) load(true); }
      catch (e) { if (e.message === 'name') { msg = tx('Dieser Name geht leider nicht. Bitte nimm einen anderen.'); draw(); } }
    }, 1500);
  }

  /* ---------- Anzeige ---------- */
  function draw() {
    const box = $('#lb'), num = n => (+n || 0).toLocaleString(LANG);
    if (!DATA) return;
    const app = id => DATA.apps.find(a => a.id === id) || { name: id, color: '#888' };
    const view = sel.view, g = sel[view], a = app(g), p = Profile.get(), week = view === 'daily' && sel.range === 'week';
    const joined = !!data?.joined, st = Sync.status();
    const needSave = joined && st.connected && !codeSaved(st.code);   // Erinnerung bleibt, bis der Code gesichert ist
    const fmt = n => view === 'high' ? HIGH[g].fmt(n)
      : view === 'streak' ? (n === 1 ? tx('1 Tag') : tx('{n} Tage', { n }))
      : g === 'needle-drop' || g === 'hit-or-miss' ? n.toLocaleString(LANG) + ' ' + tx('Pkt.') : week ? tx('{n} Stufen', { n }) : n + '/15';
    const whereOf = r => view === 'high' && r.cat && HIGH[g].where ? HIGH[g].where(r.cat) : '';
    const seg = (items, cur, attr, cls = '') => `<div class="seg lb-seg ${cls}">${Object.entries(items).map(([k, v]) => `<button class="${k === cur ? 'on' : ''}" ${attr}="${k}">${v}</button>`).join('')}</div>`;

    // Kopf: Wertung, Spiel, Optionen
    let opts = '';
    if (view === 'daily') opts = seg({ day: tx('Heute'), week: tx('Diese Woche') }, sel.range, 'data-lb-range');
    const pickList = (items, cur, attr) => `<select class="lb-pick" ${attr}>${Object.entries(items).map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
    if (view === 'high') { const c = highCombo(g); opts = HIGH[g].opts.filter(([k]) => !HIGH[g].only || HIGH[g].only(k, c)).map(([k, vals]) => { const items = Object.fromEntries(Object.entries(vals).map(([x, y]) => [x, tx(y)]));
      return Object.keys(items).length > 5 ? pickList(items, c[k], 'data-lb-' + k) : seg(items, c[k], 'data-lb-' + k); }).join(''); }
    const hint = view === 'high' ? tx(HIGH[g].hintFor?.(highCombo(g)) || HIGH[g].hint || 'Gewertet wird dein Rekord mit der Songauswahl „Alle“.')
      : view === 'streak' ? tx('Tage in Folge mit gespielter Tages-Challenge.') : '';

    // Liste: Treppchen für die ersten drei, danach Zeilen
    const hide = blocked(), isHid = r => !r.me && hide.includes(r.pid), top = (data?.top || []).filter(r => showHidden || !isHid(r));
    const nameOf = r => r.hidden ? `<i class="lb-hid">${tx('Name ausgeblendet')}</i>` : `<span data-no-tx>${esc(r.name)}</span>`;
    const act = r => !(actFor && r.pid === actFor && !r.me) ? ''
      : isHid(r) ? `<div class="lb-act"><button data-lb-unhide>${tx('Wieder zeigen')}</button><button data-lb-cancel>${tx('Abbrechen')}</button></div>`
      : actStep === 'why' ? `<div class="lb-act"><p class="lb-why">${tx('Warum meldest du den Namen?')}</p>${Object.entries(REASONS).map(([k, v]) => `<button data-lb-reason="${k}">${tx(v)}</button>`).join('')}<button data-lb-cancel>${tx('Abbrechen')}</button></div>`
      : `<div class="lb-act"><button data-lb-report>${tx('Name melden')}</button><button data-lb-block>${tx('Ausblenden')}</button><button data-lb-cancel>${tx('Abbrechen')}</button></div>`;
    const tap = r => r.me || !r.pid ? '' : ` data-lb-pid="${esc(r.pid)}" role="button" tabindex="0" aria-label="${esc(r.hidden ? tx('Name ausgeblendet') : r.name)} – ${tx('Melden oder ausblenden')}"`;
    const pod = (r, place) => r ? `<div class="pod p${place}${r.me ? ' me' : ''}${isHid(r) ? ' lb-off' : ''}"${tap(r)}>
        <div class="pod-emo">${esc(r.emoji)}<span class="pod-medal">${MEDAL[r.rank - 1] || r.rank}</span></div>
        <div class="pod-name">${nameOf(r)}</div><div class="pod-score">${esc(fmt(r.score))}</div>${whereOf(r) ? `<div class="pod-where">${esc(whereOf(r))}</div>` : ''}
        <div class="pod-step"><span>${r.rank}</span></div></div>` : `<div class="pod p${place} empty"><div class="pod-step"></div></div>`;
    const row = r => `<div class="lb-row${r.me ? ' me' : ''}${isHid(r) ? ' lb-off' : ''}"${tap(r)}><span class="lb-rank">${num(r.rank)}</span>
      <span class="lb-emo">${esc(r.emoji)}</span>
      <span class="lb-name"><span class="lb-n">${nameOf(r)}</span>${week && r.days > 1 ? `<small>${tx('{n} Tage', { n: r.days })}</small>` : whereOf(r) ? `<small class="lb-where">${esc(whereOf(r))}</small>` : ''}</span>
      <b class="lb-score">${esc(fmt(r.score))}</b></div>${act(r)}`;
    const empty = view === 'high' ? tx('Noch keine Rekorde in dieser Wertung.') : view === 'streak' ? tx('Gerade hat niemand eine laufende Serie.')
      : week ? tx('Diese Woche hat noch niemand gespielt.') : tx('Heute hat noch niemand gespielt.');
    let body;
    if (!data) body = `<div class="lb-empty">${busy || !msg ? `<span class="lb-spin"></span>${tx('Lade …')}` : esc(msg)}</div>`;
    else if (!top.length) body = `<div class="lb-empty"><span class="lb-big">${VIEWS[view].icon}</span>${empty}<br><a class="lb-link" href="${esc(a.url)}">${tx('Jetzt {g} spielen', { g: esc(a.name) })} →</a></div>`;
    else body = `<div class="lb-podium">${pod(top[1], 2)}${pod(top[0], 1)}${pod(top[2], 3)}</div>${top.slice(0, 3).map(act).join('')}`
      + (top.length > 3 || data.me ? `<div class="lb-list">${top.slice(3).map(row).join('')}${data.me ? `<div class="lb-gap">⋯</div>${row(data.me)}` : ''}</div>` : '');

    // Unten fest: dein Platz – oder Mitmachen
    let bar = '';
    if (data && joined) {
      const mine = top.find(r => r.me) || data.me;
      if (mine?.reported && !msg) msg = tx('Dein Name wurde mehrfach gemeldet und ist für andere ausgeblendet. Mit einem neuen Namen bist du wieder sichtbar.');
      const where = mine ? `<b>${tx('Platz {r}', { r: num(mine.rank) })}</b> <span>${tx('von {n}', { n: num(data.n) })}</span>`
        : view === 'daily' ? `<span>${week ? tx('Diese Woche noch kein Ergebnis') : tx('Heute noch kein Ergebnis')}</span>`
        : view === 'high' ? `<span>${tx('Noch kein Rekord in dieser Wertung')}</span>` : `<span>${tx('Gerade keine laufende Serie')}</span>`;
      const go = !mine || (view === 'daily' && !week && !DAILY_RESULTS[g]?.().some(r => r.day === todayOf(g)));
      bar = `<div class="lb-me"><span class="lb-emo big">${esc(p.emoji)}</span>
        <span class="lb-me-t"><span class="lb-me-n" data-no-tx>${esc(p.name || '')}</span><span class="lb-me-w">${where}</span></span>
        ${mine ? `<b class="lb-me-s">${esc(fmt(mine.score))}</b>` : ''}${go ? `<a class="lb-me-go" href="${esc(a.url)}">▶ ${tx('Spielen')}</a>` : ''}</div>`;
    } else if (data) {
      bar = `<div class="lb-me join"><p>${tx('Mach mit! Dein Name, deine Rekorde und deine Punkte der Tages-Challenges sind dann für alle sichtbar – ohne E-Mail und Passwort.')}</p>
        <div class="lb-form"><button class="lb-emo big lb-emo-btn" id="lbEmoji" type="button" aria-label="${tx('Avatar wechseln')}">${esc(p.emoji)}</button>
          <input id="lbName" class="lb-input" maxlength="24" placeholder="${tx('Dein Name')}" value="${esc(p.name || '')}" autocomplete="nickname" enterkeyhint="go" data-no-tx>
          <button class="sync-go" id="lbJoin" ${joining ? 'disabled' : ''}>${joining ? '…' : tx('Mitmachen')}</button></div></div>`;
    }

    const views = Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => [k, `<span class="lb-vi">${v.icon}</span>${tx(v.name)}`]));
    box.style.setProperty('--c', a.color || '#888');
    sheet.style.setProperty('--c', a.color || '#888');
    box.innerHTML = `
      <div class="lb-top">
        ${seg(views, view, 'data-lb-view', 'lb-views')}
        <div class="lb-games">${VIEWS[view].games.map(id => { const x = app(id); return `<button class="lb-game${id === g ? ' on' : ''}" data-lb-game="${id}" title="${esc(x.name)}" aria-label="${esc(x.name)}" style="--c:${esc(x.color || '#888')}">${x.icon ? `<img src="${esc(x.icon)}" alt="">` : ''}<span>${esc(x.name)}</span></button>`; }).join('')}</div>
        ${opts}
        ${hint ? `<p class="lb-hint">${hint}</p>` : ''}
      </div>
      ${msg && data && !(fresh && needSave && !undoPid) ? `<div class="lb-msg${fresh ? ' ok' : ''}" role="status">${esc(msg)}${undoPid ? `<button class="lb-save" id="lbUndo">${tx('Rückgängig')}</button>` : ''}</div>` : ''}
      ${needSave ? `<div class="lb-msg ok">${esc(fresh && !undoPid ? msg : tx('Dein Code ist noch nicht gesichert. Ohne ihn kommst du auf einem neuen Gerät nicht mehr an deine Daten.'))}<button class="lb-save" id="lbSave">${tx('Code sichern')} →</button></div>` : ''}
      <div class="lb-board">${body}</div>
      ${data ? `<div class="lb-foot">${tx('{n} Spieler', { n: num(data.n) })}${hide.length ? ` · <button class="lb-leave" id="lbUnblock">${showHidden ? tx('Ausgeblendete verbergen') : tx('{n} ausgeblendet – anzeigen', { n: hide.length })}</button>` : ''}${joined ? ` · <button class="lb-leave" id="lbLeave"><span class="lbl">${tx('Austreten')}</span></button>` : ''}</div>` : ''}
      ${bar}`;

    const pick = fn => () => { fn(); keep(); data = null; msg = ''; fresh = false; undoPid = null; draw(); load(true); };
    box.querySelectorAll('[data-lb-view]').forEach(b => b.onclick = pick(() => { sel.view = b.dataset.lbView; }));
    box.querySelectorAll('[data-lb-game]').forEach(b => b.onclick = pick(() => { sel[view] = b.dataset.lbGame; }));
    box.querySelectorAll('[data-lb-range]').forEach(b => b.onclick = pick(() => { sel.range = b.dataset.lbRange; }));
    box.querySelectorAll('[data-lb-diff]').forEach(b => b.onclick = pick(() => { sel.diff[g] = b.dataset.lbDiff; }));
    // Weitere Highscore-Optionen (mode, hmode, otcat …): Wert landet in sel[key]
    if (view === 'high') for (const [k] of HIGH[g].opts) if (k !== 'diff')
      box.querySelectorAll('[data-lb-' + k + ']').forEach(b => {
        if (b.tagName === 'SELECT') b.onchange = pick(() => { sel[k] = b.value; });
        else b.onclick = pick(() => { sel[k] = b.getAttribute('data-lb-' + k); });
      });
    if ($('#lbJoin')) {
      // Ohne Namen geht es nicht: Knopf erst aktiv, wenn mindestens 2 Zeichen eingetragen sind
      const ready = () => { $('#lbJoin').disabled = joining || $('#lbName').value.trim().length < 2; };
      $('#lbJoin').onclick = join; $('#lbName').oninput = ready; ready();
      $('#lbName').onkeydown = e => { if (e.key === 'Enter' && !$('#lbJoin').disabled) join(); };
    }
    if ($('#lbEmoji')) $('#lbEmoji').onclick = () => { const v = $('#lbName').value; Profile.pick(() => { renderProfile(); draw(); if ($('#lbName')) { $('#lbName').value = v; $('#lbName').dispatchEvent(new Event('input')); } }); };
    if ($('#lbLeave')) arm($('#lbLeave'), tx('Nochmal tippen zum Austreten'), leave);
    box.querySelectorAll('[data-lb-pid]').forEach(el => {
      const go = () => { actFor = actFor === el.dataset.lbPid ? null : el.dataset.lbPid; actStep = null; draw(); };
      el.onclick = go; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    });
    box.querySelector('.lb-act button')?.focus({ preventScroll: true });   // Tastatur/VoiceOver: gleich bei den neuen Aktionen weiter
    box.querySelectorAll('[data-lb-report]').forEach(b => b.onclick = () => { actStep = 'why'; draw(); });
    box.querySelectorAll('[data-lb-reason]').forEach(b => b.onclick = () => report(actFor, b.dataset.lbReason));
    box.querySelectorAll('[data-lb-block]').forEach(b => b.onclick = () => { block(actFor); undoPid = actFor; actFor = null; msg = tx('Ausgeblendet – nur auf diesem Gerät.'); fresh = true; draw(); });
    box.querySelectorAll('[data-lb-unhide]').forEach(b => b.onclick = () => { unblock(actFor); actFor = null; draw(); });
    box.querySelectorAll('[data-lb-cancel]').forEach(b => b.onclick = () => { actFor = null; actStep = null; draw(); });
    if ($('#lbUnblock')) $('#lbUnblock').onclick = () => { showHidden = !showHidden; actFor = null; draw(); };
    if ($('#lbUndo')) $('#lbUndo').onclick = () => { unblock(undoPid); undoPid = null; msg = ''; fresh = false; draw(); };
    if ($('#lbSave')) $('#lbSave').onclick = () => { sheet.close(); fresh = false; msg = ''; $('#syncCta').click(); };
  }

  /* ---------- Fenster ---------- */
  /** preset (aus der Adresse, z. B. von Needle Drop): „spiel/wertung/kategorie.stufe“ */
  function open(preset) {
    if (!sheet.open) { msg = ''; fresh = false; undoPid = null; actFor = null; actStep = null; showHidden = false; }   // alte Meldungen nicht wieder zeigen
    const [game, view, cat] = String(preset || '').split('/');
    if (VIEWS[view]?.games.includes(game)) {
      sel.view = view; sel[view] = game;
      if (view === 'high' && game === 'needle-drop' && cat) {
        const [c, d] = cat.split('.'), o = Object.fromEntries(HIGH[game].opts);
        if (o.ndcat[c]) sel.ndcat = c;   // auch 'best'
        if (o.diff[d]) sel.diff[game] = d;
      }
      keep(); data = null;
    }
    if (!sheet.open) sheet.showModal(); draw(); load(true);
  }
  sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });

  /** Von außen: Seite neu gezeichnet, Code verbunden/getrennt, zurück aus einem Spiel.
      Fenster offen → neu zeichnen und laden; sonst nur neue Ergebnisse im Hintergrund eintragen. */
  async function refresh() {
    if (!Sync.status().connected) idCache = null;
    if (sheet.open) { if (document.activeElement?.id !== 'lbName') { draw(); load(); } return; }
    if (Date.now() - sentAt < 30000) return;
    const id = await myId();
    if (id) sendAll().catch(() => {});
  }
  return { open, refresh, profileChanged };
})();
