// Was alle Seiten gemeinsam haben: Anmeldung, Server, Bausteine, Dialog.
// Namen von Kindern und Gruppen schreiben Fremde: Alles kommt als Text in die Seite, nie als HTML.
const Verwaltung = (() => {
  const { sperrHinweis } = AdminKern;
  const API = 'https://1x1-api.marco-moebus.workers.dev', SCHLUESSEL = 'rechenheld-anmeldung';
  const NICHT = 'Das hat nicht geklappt.', NEU_ANMELDEN = 'Bitte melde dich neu an.';
  const ALTER_SERVER = 'Der Server ist noch nicht auf dem neuen Stand. Bitte versuch es später noch einmal.';
  const TITEL = document.title;

  // ── Bausteine ──
  // h('button', { class: 'k', on: { click } }, 'Text', …): Attribute mit null, undefined oder false entfallen.
  function h(name, attribute, ...kinder) {
    const e = document.createElement(name);
    for (const [k, wert] of Object.entries(attribute || {})) {
      if (k === 'on') Object.entries(wert).forEach(([art, tu]) => e.addEventListener(art, tu));
      else if (wert !== null && wert !== undefined && wert !== false) e.setAttribute(k, wert === true ? '' : wert);
    }
    e.append(...kinder.flat(9).filter(k => k !== null && k !== undefined && k !== false && k !== ''));
    return e;
  }
  // f: Name des Elements für den Fokus. mal() und der Dialog geben ihn an das Element mit demselben Namen zurück.
  const knopf = (text, tu, { art = '', f, ...mehr } = {}) => h('button', { type: 'button', class: `k ${art}`, 'data-f': f, on: tu && { click: tu }, ...mehr }, text);
  const verweis = (text, ziel, mehr) => h('a', { class: 'k', href: ziel, ...mehr }, text);
  const feld = (text, mehr) => h('label', { class: 'feld' }, text, h('input', { autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...mehr }));
  const pinFeld = (text, name, mehr) => feld(text, { name, inputmode: 'numeric', maxlength: 4, ...mehr });
  const fehlerFeld = () => h('div', { class: 'fehler', role: 'alert' });
  const kopf = (...inhalt) => h('header', null, h('div', { class: 'innen' }, inhalt));
  const haupt = (...inhalt) => h('main', null, h('div', { class: 'innen' }, inhalt));
  const ueberschrift = text => h('h1', { tabindex: -1, 'data-f': 'titel' }, text);

  // Tabelle mit ausdrücklichen Rollen: Auf schmalen Geräten steht jede Zeile als Block da, sonst ginge der Aufbau für die Vorlesehilfe verloren.
  // spalten: { t: Titel, r: rechtsbündig, breit, aktion }. Die erste Zelle mit { kopf: Inhalt } ist der Name der Zeile.
  function tabelle(spalten, zeilen, stapelbar) {
    const klasse = s => [s.r && 'r', s.breit && 'breit', s.aktion && 'aktion r'].filter(Boolean).join(' ') || null;
    return h('div', { class: 'kasten' }, h('table', { role: 'table', class: stapelbar && 'stack' },
      h('thead', { role: 'rowgroup' }, h('tr', { role: 'row' }, spalten.map(s => h('th', { role: 'columnheader', class: klasse(s) }, s.t)))),
      h('tbody', { role: 'rowgroup' }, zeilen.map(z => h('tr', { role: 'row' }, z.map((inhalt, i) => (inhalt && inhalt.kopf
        ? h('th', { role: 'rowheader' }, inhalt.kopf)
        : h('td', { role: 'cell', class: klasse(spalten[i]), 'data-l': stapelbar && !spalten[i].aktion && spalten[i].t }, inhalt))))))));
  }

  // Satz mit dem Löschdatum: ab 30 Tagen vorher fett und orange
  const loeschSatz = (text, loeschtag, heute) => (AdminKern.baldGeloescht(loeschtag, heute) ? h('p', null, h('strong', { class: 'bald' }, text)) : h('p', { class: 'leise' }, text));

  // ── Gerüst ──
  const app = h('div'), dlg = h('dialog', { 'aria-labelledby': 'd-titel' }), toast = h('p', { id: 'toast', role: 'status' });
  let seite, lauf = 0, beschaeftigt = false, zurueckZu = null, spaeter = [], toastUhr;

  function melde(text) {
    const imDialog = dlg.open && dlg.querySelector('[role=status]');
    if (imDialog) { imDialog.textContent = text; return; }
    leereMeldung();
    toast.textContent = text;
    toast.classList.add('an');
    toastUhr = setTimeout(leereMeldung, 6000);
  }
  // Fehler einer Aktion. Ist ihr Dialog inzwischen zu, steht der Text als Meldung da.
  const zeigeFehler = (feld, text) => { if (feld.isConnected) feld.textContent = text; else meldeSpaeter(text); };
  // Gehört eine Meldung nicht zum offenen Dialog, wartet sie, bis er zu ist.
  const meldeSpaeter = text => { if (dlg.open) spaeter.push(text); else melde(text); };
  function leereMeldung() {
    clearTimeout(toastUhr);
    toast.classList.remove('an');
    toast.textContent = '';
  }
  const kopiere = (text, was) => Promise.resolve().then(() => navigator.clipboard.writeText(text))
    .then(() => melde(`${was} ist kopiert.`), () => melde('Kopieren geht hier nicht. Bitte von Hand markieren.'));

  const fokusAuf = name => {
    const ziel = [...app.querySelectorAll('[data-f]')].find(e => e.dataset.f === name) || app.querySelector('h1');
    if (ziel) ziel.focus({ preventScroll: true });
  };
  function mal(...inhalt) {
    const name = app.contains(document.activeElement) ? document.activeElement.dataset.f : null;
    const links = app.querySelector('nav')?.scrollLeft || 0;
    app.replaceChildren(...inhalt);
    if (name) fokusAuf(name);
    const nav = app.querySelector('nav');
    if (!nav) return;
    nav.scrollLeft = links; // der gewählte Reiter bleibt ganz zu sehen
    const da = nav.querySelector('[aria-current]').getBoundingClientRect(), rand = nav.getBoundingClientRect();
    if (da.right > rand.right) nav.scrollLeft += da.right - rand.right + 24;
    else if (da.left < rand.left) nav.scrollLeft += da.left - rand.left - 24;
  }

  // ── Dialog ──
  function dialog(titel, ...inhalt) {
    if (!dlg.open) zurueckZu = document.activeElement?.dataset.f;
    dlg.replaceChildren(h('div', { class: 'stapel' }, h('h2', { id: 'd-titel', tabindex: -1 }, titel), inhalt, h('p', { class: 'leise', role: 'status' })));
    // Ein Doppeltipp auf „… löschen“ soll nicht gleich die Rückfrage bestätigen, die an derselben Stelle erscheint.
    const rot = [...dlg.querySelectorAll('[type=button].voll')];
    rot.forEach(k => { k.disabled = true; });
    setTimeout(() => rot.forEach(k => { k.disabled = false; }), 400);
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    (dlg.querySelector('input') || dlg.querySelector('h2')).focus();
  }
  const schliesse = () => { if (dlg.open) dlg.close(); };
  const abbrechen = (text = 'Abbrechen') => knopf(text, schliesse);
  dlg.addEventListener('cancel', e => { if (beschaeftigt) e.preventDefault(); });
  dlg.addEventListener('close', () => {
    if (dlg.open) return;
    dlg.replaceChildren(); // die PIN einer neuen Gruppe soll danach nirgends mehr stehen
    if (zurueckZu) fokusAuf(zurueckZu);
    zurueckZu = null;
    // Die Bestätigung aus dem Dialog, der gerade zuging, steht schon da und bleibt stehen.
    if (spaeter.length) melde([toast.textContent, ...spaeter].filter(Boolean).join(' '));
    spaeter = [];
  });

  // ── Server ──
  const lies = () => { try { return JSON.parse(sessionStorage.getItem(SCHLUESSEL)) || {}; } catch { return {}; } };
  async function frage(methode, pfad, inhalt) {
    const { anmeldung } = lies(), abbruch = new AbortController(), uhr = setTimeout(() => abbruch.abort(), 20000);
    let res, daten;
    try {
      res = await fetch(API + pfad, {
        method: methode, signal: abbruch.signal, body: inhalt && JSON.stringify(inhalt),
        headers: { ...(inhalt && { 'Content-Type': 'application/json' }), ...(anmeldung && { 'X-Verwaltung': anmeldung }) },
      });
      daten = await res.json();
    } catch { daten = null; } finally { clearTimeout(uhr); }
    if (res && res.ok && daten) return daten;
    throw { status: res ? res.status : 0, retryAfter: daten?.retryAfter };
  }
  // Für alles nach dem Anmelden. Ist die Seite inzwischen abgemeldet oder verlassen, kommt nie eine Antwort.
  async function hole(...was) {
    const meiner = lauf, nie = new Promise(() => {});
    try {
      const daten = await frage(...was);
      return meiner === lauf ? daten : nie;
    } catch (e) {
      if (meiner !== lauf) return nie;
      if (e.status !== 401 && e.status !== 403) throw e;
      abmelden(NEU_ANMELDEN);
      return nie;
    }
  }
  // Es kam gar keine brauchbare Antwort: Vielleicht hat der Server trotzdem gespeichert.
  const ohneAntwort = e => e.status !== undefined && e.status < 400;
  const fehlerText = (e, was) => (e.status === 429 ? sperrHinweis(e.retryAfter, was) : NICHT);

  // Führt eine Aktion genau einmal aus, solange sie läuft. Fehler stehen im Feld daneben.
  async function einmal(ausloeser, fehler, aktion, text = fehlerText) {
    if (beschaeftigt) {
      if (!ausloeser.hasAttribute('aria-disabled')) zeigeFehler(fehler, 'Einen Moment, die letzte Änderung wird noch gespeichert.');
      return;
    }
    const meiner = lauf;
    beschaeftigt = true;
    ausloeser.setAttribute('aria-disabled', 'true');
    fehler.textContent = '';
    try { await aktion(); } catch (e) {
      if (meiner === lauf) zeigeFehler(fehler, text(e));
      if (e.status === undefined) throw e; // Fehler im Skript oder im Browser, nicht vom Server
    } finally {
      if (meiner === lauf) beschaeftigt = false;
      ausloeser.removeAttribute('aria-disabled');
    }
  }
  function formular(attribute, inhalt, knoepfe, absenden, text) {
    const fehler = fehlerFeld();
    const f = h('form', { class: 'stapel', novalidate: true, ...attribute, on: { submit: e => {
      e.preventDefault();
      const werte = Object.fromEntries(new FormData(f));
      einmal(f.querySelector('button:not([type=button])'), fehler, () => absenden(werte, t => zeigeFehler(fehler, t)), text);
    } } }, inhalt, fehler, knoepfe);
    return f;
  }

  // ── Laden ──
  // Mehrere Abfragen, jede für sich: Scheitert eine, holt „Noch einmal versuchen“ nur sie.
  function quellen(pfade, zeichne) {
    const stand = {};
    async function lade(name) {
      const z = stand[name] = { laedt: true };
      zeichne();
      try { z.daten = await hole('GET', pfade[name]()); } catch (e) { z.fehler = e; }
      z.laedt = false;
      if (stand[name] === z) zeichne(); // eine neuere Anfrage hat Vorrang
    }
    const daten = name => stand[name]?.daten;
    // Was statt des Inhalts dasteht, solange etwas fehlt, sonst null
    function luecke(...namen) {
      const kaputt = namen.filter(n => stand[n]?.fehler);
      if (kaputt.length) {
        return h('div', { class: 'feldblau stapel', role: 'alert' }, h('p', null, fehlerText(stand[kaputt[0]].fehler)),
          h('div', null, knopf('Noch einmal versuchen', () => kaputt.forEach(lade), { f: 'nochmal' })));
      }
      return namen.every(daten) ? null : h('p', { class: 'leise' }, 'Lädt …');
    }
    return { lade, daten, luecke, stand };
  }

  // ── Anmelden ──
  async function sha256(text) {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  function raeume() {
    lauf++;
    beschaeftigt = false;
    zurueckZu = null;
    spaeter = [];
    leereMeldung();
    schliesse();
    dlg.replaceChildren();
    app.replaceChildren();
    document.title = TITEL;
  }
  function abmelden(text) {
    sessionStorage.removeItem(SCHLUESSEL);
    zeigeAnmelden(text);
    fokusAuf('titel');
  }
  function zeigeAnmelden(text) {
    raeume();
    const { titel, felder, knopfText, hinweis, pruefe, pfad, anfrage, falsch, was } = seite.anmelden(!!text);
    const { oben } = Verwaltung;
    const f = formular({ class: 'feldblau stapel' }, [h('h2', null, titel), felder], [h('button', { class: 'k haupt' }, knopfText), h('p', { class: 'leise' }, hinweis)],
      async (werte, sage) => {
        const fehlt = pruefe(werte);
        if (fehlt) return sage(fehlt);
        const antwort = await frage('POST', pfad, await anfrage(werte));
        sessionStorage.setItem(SCHLUESSEL, JSON.stringify(seite.merke(antwort)));
        los();
        app.querySelector('h1')?.focus();
      },
      e => {
        f.querySelector('[type=password]').value = '';
        return e.status === 401 || e.status === 403 ? falsch : e.status === 404 ? ALTER_SERVER : fehlerText(e, was);
      });
    app.replaceChildren(h('header', null, h('div', { class: 'innen unten' }, oben ? h('div', { class: 'zeile' }, verweis(oben.text, oben.ziel, { 'data-f': 'zurueck' })) : h('p', { class: 'leise' }, 'Rechenheld · Verwaltung'), h('div', { class: oben && 'oben' }, ueberschrift('Anmelden')))),
      haupt(h('div', { class: 'login' }, f)));
    if (text) f.querySelector('[role=alert]').textContent = text;
  }
  const abmeldeKnopf = () => knopf('Abmelden', () => abmelden(), { f: 'abmelden' });

  function los() {
    raeume();
    const a = lies();
    if (a.anmeldung && seite.passt(a)) seite.zeige(a);
    else zeigeAnmelden();
  }
  // s: { anmelden(abgelaufen), merke(antwort), passt(anmeldung), zeige(anmeldung) }
  function start(s) {
    if (window.top !== window.self) return; // in einem fremden Rahmen bleibt die Seite leer
    seite = s;
    document.body.append(app, dlg, toast);
    // Der Browser hebt verlassene Seiten auf und zeigt sie bei „Zurück“ unverändert: ohne Daten verlassen, beim Zurückkehren neu prüfen.
    addEventListener('pagehide', raeume);
    addEventListener('pageshow', e => { if (e.persisted) los(); });
    los();
  }

  return { h, knopf, verweis, feld, pinFeld, fehlerFeld, kopf, haupt, ueberschrift, tabelle, loeschSatz, mal, melde, meldeSpaeter, kopiere, dialog, schliesse, abbrechen, hole, ohneAntwort, fehlerText, einmal, formular, quellen, sha256, abmelden, abmeldeKnopf, start };
})();
