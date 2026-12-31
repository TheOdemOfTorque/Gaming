// Die Seite einer Gruppe. V.oben, falls gesetzt: { text, ziel, passt(anmeldung) } für einen Verweis oben links.
(() => {
  const K = AdminKern, V = Verwaltung;
  const { h, knopf, fehlerFeld, tabelle, dialog, schliesse, abbrechen, hole, einmal, melde } = V;
  const REITER = ['Kinder', 'Üben', 'Rangliste', 'Herausforderungen', 'Verwalten'];
  const BRAUCHT = { Kinder: ['kinder'], Üben: ['kinder'], Rangliste: ['rang'], Herausforderungen: ['duelle'], Verwalten: [] };
  const NIEMAND = 'Noch ist kein Kind dabei. Gib den Code weiter, dann geht es los.';
  const KEIN_STAND = 'Der Lernstand erscheint nach dem ersten Training mit Internet.';
  const FILTER = { Alle: () => true, Offen: d => d.stand === 'offen', Beendet: d => d.stand !== 'offen' };
  let S, Q;

  const wunschCode = () => (new URLSearchParams(location.search).get('gruppe') || '').trim().toUpperCase();
  const pfad = teil => `/api/admin/${teil}/${encodeURIComponent(S.code)}`;
  const kinder = () => Q.daten('kinder')?.players || [];
  const duelle = () => Q.daten('duelle')?.herausforderungen || [];
  const nichtGespeichert = (e, ohne) => (V.ohneAntwort(e) ? ohne : e.status === 429 ? V.fehlerText(e) : 'Das hat nicht geklappt. Versuch es noch einmal.');
  const echterName = () => Q.daten('gruppe')?.name || S.name; // kann fehlen, solange die Gruppe noch lädt
  const name = () => echterName() || S.code;

  function zeige(a) {
    S = { code: a.code || wunschCode(), name: a.name, oben: V.oben?.passt(a) ? V.oben : null, reiter: 'Kinder', filter: 'Alle', bereich: 'einmaleins', woche: K.wochen(Date.now())[0][0], tag: null };
    Q = V.quellen({
      gruppe: () => pfad('group'), kinder: () => pfad('players'), duelle: () => pfad('herausforderungen'),
      rang: () => `/api/leaderboard/${encodeURIComponent(S.code)}?zeitraum=woche&bereich=${S.bereich}&date=${S.woche}`,
    }, zeichne);
    ladeAlles();
  }
  function ladeAlles() {
    delete Q.stand.rang; // kommt neu, sobald der Reiter offen ist
    ['gruppe', 'kinder', 'duelle'].forEach(Q.lade);
  }

  // ── Gerüst ──
  function zeichne() {
    if (S.reiter === 'Rangliste' && !Q.stand.rang) return void Q.lade('rang');
    document.title = `${name()} · Rechenheld Verwaltung`;
    const weg = Q.stand.gruppe?.fehler?.status === 404;
    const offen = duelle().filter(FILTER.Offen).length, n = Q.daten('kinder') && kinder().length;
    V.mal(V.kopf(
      h('div', { class: 'zeile' }, S.oben ? V.verweis(S.oben.text, S.oben.ziel, { 'data-f': 'zurueck' }) : h('span', { class: 'leise' }, 'Rechenheld · Verwaltung'), V.abmeldeKnopf()),
      h('div', { class: 'oben' }, V.ueberschrift(name())),
      h('p', { class: 'leise' }, n === undefined ? '\u00a0' : K.anzahl(n, 'Kind', 'Kinder')),
      weg ? h('div', { class: 'unten' }) : h('nav', { 'aria-label': 'Bereiche der Gruppe' }, REITER.map(r => h('button', {
        type: 'button', 'data-f': `reiter-${r}`, 'aria-current': r === S.reiter && 'page', on: { click: () => { S.reiter = r; zeichne(); } },
      }, r, r === 'Herausforderungen' && offen > 0 && [' ', h('span', { class: 'zahl' }, offen)]))),
    ), V.haupt(weg ? h('p', { class: 'feldblau' }, 'Diese Gruppe gibt es nicht.') : [Q.stand.gruppe?.fehler ? Q.luecke('gruppe', ...BRAUCHT[S.reiter]) : null, inhalt()]));
  }
  // Fehlt die Gruppe selbst, nennt der Kasten darüber den Fehler schon.
  function inhalt() {
    const fehlt = Q.luecke(...BRAUCHT[S.reiter]);
    const kasten = fehlt && !(Q.stand.gruppe?.fehler && fehlt.getAttribute('role')) ? fehlt : null;
    return BEREICH[S.reiter](!fehlt, kasten);
  }
  const wahl = (text, wert, liste, setze, f) => h('label', { class: 'feld' }, text,
    h('select', { 'data-f': f, on: { change: e => setze(e.target.value) } }, liste.map(([w, t]) => h('option', { value: w, selected: w === wert }, t))));

  // ── Reiter ──
  const BEREICH = {
    Kinder(da, luecke) {
      const k = K.nachAktivitaet(kinder()), heute = Q.daten('kinder')?.heute, fehlt = k.filter(ohneZustimmung);
      const mitEltern = k.some(x => typeof x.zugestimmt === 'boolean'); // Ein älterer Server sagt dazu nichts.
      return [
        fehlt.length > 0 && zustimmungHinweis(fehlt.map(x => x.nickname)),
        !da ? luecke : !k.length ? h('p', { class: 'feldblau' }, NIEMAND) : h('section', { class: 'stapel' },
          h('h2', null, K.aktivSatz(k.filter(x => x.aktiv7d).length, k.length)),
          tabelle([{ t: 'Kind' }, { t: 'Zuletzt aktiv' }, { t: 'Aktive Tage, letzte 30' }, ...(mitEltern ? [{ t: 'Eltern' }] : []), { t: '', aktion: true }], k.map(x => [
            { kopf: x.nickname }, K.zuletztText(x.zuletzt, heute, x.dabeiSeit), balken(x.activeDays30d || 0),
            ...(mitEltern ? [ohneZustimmung(x) ? h('span', { class: 'schild o' }, 'Zustimmung fehlt') : h('span', { class: 'schild g' }, 'zugestimmt')] : []),
            knopf('Öffnen', () => zeigeKind(x), { f: `kind-${x.id}`, 'aria-label': `${x.nickname} öffnen` }),
          ]), true)),
        h('section', { class: 'feldblau zwei' },
          h('div', { class: 'stapel' }, h('h2', null, 'Kinder einladen'), h('p', { class: 'code' }, S.code),
            h('div', null, knopf('Code kopieren', () => V.kopiere(S.code, 'Der Code'), { f: 'code' })),
            h('p', { class: 'leise' }, 'Diesen Code brauchen Kinder, um beizutreten. Gib ihn nur an Kinder deiner Gruppe weiter.')),
          Q.daten('gruppe') && beitritt(Q.daten('gruppe'))),
      ];
    },
    Üben(da, luecke) {
      const k = K.nachName(kinder());
      if (!da) return luecke;
      if (!k.length) return h('p', { class: 'feldblau' }, NIEMAND);
      const zeit = (x, art) => K.dauer((x.sessions7d || []).find(z => z.game_mode === art)?.total_s).replace(/(\d) /g, '$1\u00a0');
      return [
        h('section', { class: 'stapel' }, h('h2', null, 'Übungszeit in den letzten 7 Tagen'),
          tabelle([{ t: 'Kind' }, { t: 'Training', r: true }, { t: 'Blitz', r: true }, { t: 'Marathon', r: true }],
            k.map(x => [{ kopf: x.nickname }, ...['training', 'blitz', 'turnier'].map(art => zeit(x, art))])),
          h('p', { class: 'leise' }, 'Spielzeiten in Lumo, Space Invader und der Knobelwerkstatt sind nicht dabei.')),
        h('section', { class: 'stapel' }, h('div', { class: 'zeile' }, h('h2', null, 'Lernstand im Einmaleins'), k.some(x => x.reiheStats) && legende()),
          !k.some(x => x.reiheStats) ? h('p', { class: 'feldblau' }, KEIN_STAND) : [
            tabelle([{ t: 'Kind' }, { t: 'Reihen 1 bis 10', breit: true }, { t: 'Sicher', r: true }],
              k.map(x => [{ kopf: x.nickname }, reihen(x), `${K.lernstand(x.reiheStats).filter(r => r.wort === 'sicher').length}\u00a0von\u00a010`]), true),
            h('p', { class: 'leise' }, '„Sicher“ heißt: sechs Runden mit dieser Reihe hintereinander ohne Fehler. Der Stand kommt nach jedem Training, wenn das Gerät Internet hat.')]),
        h('section', { class: 'feldblau stapel' }, h('h3', null, 'Plus, Minus und die Themen ab Klasse 5'),
          h('p', null, 'Den Lernstand dieser Bereiche schickt die App bisher nicht. Blitz-Runden daraus stehen in der Rangliste.')),
      ];
    },
    Rangliste(da, luecke) {
      const e = Q.daten('rang')?.entries || [], mitUmfang = S.bereich === 'einmaleins', bereich = K.BEREICHE.find(b => b[0] === S.bereich)[1];
      const setze = was => wert => { S[was] = wert; Q.lade('rang'); };
      return h('section', { class: 'stapel' }, h('h2', null, 'Beste Blitz-Runde der Woche'),
        h('div', { class: 'formular schmal' }, wahl('Woche', S.woche, K.wochen(Date.now()), setze('woche'), 'woche'), wahl('Bereich', S.bereich, K.BEREICHE, setze('bereich'), 'bereich')),
        !da ? luecke : !e.length ? h('p', { class: 'feldblau' }, `In dieser Woche hat noch niemand einen Blitz in „${bereich}“ gespielt.`)
          : tabelle([{ t: 'Platz' }, { t: 'Kind' }, { t: 'Richtige', r: true }, ...(mitUmfang ? [{ t: 'Aufgaben' }] : [])],
            e.map((r, i) => [i + 1, { kopf: r.nickname }, r.correct_count, ...(mitUmfang ? [{ klein: 'kleines 1×1', gross: 'großes 1×1' }[r.umfang]] : [])])),
        h('p', { class: 'leise' }, `Genau diese Liste sehen auch die Kinder.${mitUmfang ? ' Im Einmaleins zählen nur Runden mit allen Reihen.' : ''}`));
    },
    Herausforderungen(da, luecke) {
      const alle = duelle(), z = alle.filter(FILTER[S.filter]), heute = Q.daten('kinder')?.heute || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
      if (!da) return luecke;
      if (!alle.length) return h('p', { class: 'feldblau' }, 'In den letzten 30 Tagen gab es keine Herausforderungen.');
      return h('section', { class: 'stapel' },
        h('div', { class: 'zeile' }, h('h2', null, K.wartenSatz(alle.filter(FILTER.Offen).length)),
          h('div', { class: 'filter', role: 'group', 'aria-label': 'Filter' }, Object.keys(FILTER).map(f => h('button', {
            type: 'button', 'data-f': `filter-${f}`, 'aria-pressed': String(f === S.filter), on: { click: () => { S.filter = f; zeichne(); } } }, f)))),
        !z.length ? h('p', { class: 'feldblau' }, 'Hier ist gerade nichts.')
          : tabelle([{ t: 'Wer fordert wen heraus' }, { t: 'Wann' }, { t: 'Aufgaben' }, { t: 'Stand' }, { t: 'Richtige' }], z.map(d => [
            { kopf: `${d.von} gegen ${d.an}` }, K.zeitpunkt(d.am, heute), K.aufgabenText(d.aufgaben),
            h('span', { class: `schild ${{ offen: 'o', gespielt: 'g' }[d.stand] || 'n'}` }, d.stand === 'offen' ? 'wartet' : d.stand), h('span', null, K.ausgangText(d)),
          ]), true),
        h('p', { class: 'leise' }, 'Die letzten 30 Tage, neueste zuerst. Hier stehen nur Herausforderungen innerhalb der Gruppe.'));
    },
    Verwalten() {
      const tage = K.loeschTage(Date.now());
      if (!tage.some(([t]) => t === S.tag)) S.tag = tage[0][0];
      return [
        h('section', { class: 'stapel' }, h('h2', null, 'Ergebnisse eines Tages löschen'),
          h('p', null, 'Hilft, wenn jemand auf dem falschen Gerät gespielt hat. Alle Blitz-Runden der Gruppe von diesem Tag verschwinden aus der Rangliste.'),
          h('div', { class: 'formular schmal' }, wahl('Tag', S.tag, tage, t => { S.tag = t; }, 'tag'), knopf('Ergebnisse löschen …', loescheTag, { art: 'rot', f: 'tag-weg' }))),
        h('section', { class: 'gefahr zeile' }, h('div', { class: 'stapel eng breite' }, h('h2', null, 'Gruppe löschen'),
          h('p', null, 'Löscht alle Kinder der Gruppe mit Ergebnissen, Lernstand und Herausforderungen. Das lässt sich nicht rückgängig machen. Der Spielstand auf den Geräten bleibt.')),
          knopf('Gruppe löschen …', loescheGruppe, { art: 'rot', f: 'gruppe-weg' })),
      ];
    },
  };
  const ohneZustimmung = kind => kind.zugestimmt === false;
  const loeschSatz = text => V.loeschSatz(text, loeschtag(), Q.daten('kinder').heute);
  const loeschtag = () => Q.daten('kinder')?.loeschtag; // fehlt, solange die Gruppe nicht pausiert
  function zustimmungHinweis(namen) {
    const s = K.fehlendeZustimmung(namen, loeschtag());
    return h('section', { class: 'hinweis zeile' }, h('div', { class: 'stapel eng breite' }, h('h2', null, s.titel), h('p', null, s.text), s.loeschen && loeschSatz(s.loeschen)),
      echterName() && knopf('Text für die Eltern', zeigeElternText, { art: 'haupt', f: 'elterntext' }));
  }
  // Der Haken zeigt immer den Stand des Servers, er springt erst mit dessen Antwort um.
  function beitritt(gruppe) {
    const zu = !!gruppe.beitrittZu;
    const schalter = h('input', { type: 'checkbox', checked: zu, 'data-f': 'beitritt', on: { click: e => { e.preventDefault(); schalteBeitritt(schalter, gruppe, !zu); } } });
    return h('div', { class: 'stapel' }, h('h3', null, zu ? 'Die Gruppe ist geschlossen' : 'Die Gruppe ist offen'),
      h('label', { class: 'schalter' }, schalter, h('span', null, 'Niemand soll mehr beitreten')),
      S.beitrittFehler && h('div', { class: 'fehler', role: 'alert' }, S.beitrittFehler),
      h('p', { class: 'leise' }, 'Schalte das ein, sobald alle da sind. Kinder der Gruppe merken davon nichts.'));
  }
  const schalteBeitritt = (schalter, gruppe, zu) => einmal(schalter, fehlerFeld(), async () => {
    S.beitrittFehler = null;
    try { gruppe.beitrittZu = (await hole('POST', pfad('beitritt'), { zu })).beitrittZu; } catch (e) {
      S.beitrittFehler = nichtGespeichert(e, 'Es kam keine Antwort. Lade die Seite neu, dann siehst du den aktuellen Stand.');
    }
    zeichne();
  });
  function balken(tage) {
    const b = h('b');
    b.style.width = `${Math.min(100, tage / 30 * 100)}%`;
    return h('div', { class: 'balken' }, h('i', { 'aria-hidden': 'true' }, b), tage);
  }
  const FARBE = { sicher: 's2', 'übt noch': 's1', 'noch nicht geübt': 's0' };
  const reihen = kind => h('ul', { class: 'reihen', role: 'list' }, K.lernstand(kind.reiheStats).map(({ reihe, wort }) =>
    h('li', { class: FARBE[wort], title: `${reihe}er-Reihe: ${wort}` }, h('span', { 'aria-hidden': 'true' }, reihe), h('span', { class: 'vor' }, `${reihe}er-Reihe: ${wort}`))));
  const legende = () => h('div', { class: 'legende leise', 'aria-hidden': 'true' }, Object.entries(FARBE).map(([wort, f]) => h('span', null, h('i', { class: f }), wort)));

  // ── Dialoge ──
  function zeigeElternText() {
    const text = K.elternText(name(), loeschtag());
    dialog('Text für die Eltern', h('p', null, 'Schick ihn den Eltern, bei denen die Zustimmung fehlt.'), h('div', { class: 'zitat' }, text),
      h('div', { class: 'knoepfe' }, knopf('Text kopieren', () => V.kopiere(text, 'Der Text'), { art: 'haupt' }), abbrechen('Schließen')));
  }
  function zeigeKind(k) {
    dialog(k.nickname,
      h('p', null, `Dabei seit ${K.datum(k.dabeiSeit)}. An ${k.activeDays30d || 0} der letzten 30 Tage aktiv, zuletzt ${K.zuletztText(k.zuletzt, Q.daten('kinder')?.heute, k.dabeiSeit)}.`),
      ohneZustimmung(k) && h('div', { class: 'hinweis' }, h('p', null, loeschtag() ? 'Die Zustimmung der Eltern fehlt, die Gruppe macht Pause.' : 'Die Zustimmung der Eltern fehlt noch.'),
        loeschtag() && loeschSatz(`Ohne Zustimmung werden die Daten am ${K.datum(loeschtag())} gelöscht.`)),
      h('div', { class: 'stapel halb' }, h('h3', null, 'Einmaleins'), k.reiheStats ? [reihen(k), legende()] : h('p', { class: 'leise' }, KEIN_STAND)),
      h('div', { class: 'stapel halb' }, h('h3', null, 'PIN vergessen?'), h('div', null, knopf('Neue PIN geben', () => neuePin(k)))),
      h('div', { class: 'gefahr stapel halb' }, h('h3', null, 'Aus der Gruppe löschen'), h('div', { class: 'knoepfe' }, knopf(`${k.nickname} löschen …`, () => loescheKind(k), { art: 'rot' }))),
      abbrechen('Schließen'));
  }
  function neuePin(k) {
    const f = V.formular({}, [h('p', null, 'Die alte PIN gilt dann nicht mehr, und das Kind muss sich auf allen Geräten neu anmelden. Seine Ergebnisse bleiben.'), V.pinFeld('Neue PIN, 4 Ziffern', 'pin')],
      h('div', { class: 'knoepfe' }, h('button', { class: 'k haupt' }, 'Speichern'), knopf('Zurück', () => zeigeKind(k))),
      async ({ pin }, sage) => {
        if (!/^\d{4}$/.test(pin)) return sage('Die PIN hat 4 Ziffern.');
        await hole('POST', `/api/admin/players/${encodeURIComponent(k.id)}/pin?group=${encodeURIComponent(S.code)}`, { pinHash: await V.sha256(pin) });
        if (f.isConnected) schliesse();
        V.meldeSpaeter(`${k.nickname} hat jetzt eine neue PIN.`);
      },
      e => (f.isConnected ? '' : `Neue PIN für ${k.nickname}: `) + nichtGespeichert(e, 'Es kam keine Antwort. Vielleicht gilt die neue PIN schon. Speichere sie zur Sicherheit noch einmal.'));
    dialog(`Neue PIN für ${k.nickname}`, f);
  }
  // Rückfrage mit roter Schaltfläche. aktion() löscht, danach() räumt auf und meldet.
  function rueckfrage(titel, texte, aktion, danach, zurueck) {
    const fehler = fehlerFeld();
    const ja = knopf('Löschen', () => einmal(ja, fehler, async () => { const e = await aktion(); if (ja.isConnected) schliesse(); danach(e); }), { art: 'rot voll' });
    dialog(titel, texte.map(t => h('p', null, t)), fehler, h('div', { class: 'knoepfe' }, ja, zurueck || abbrechen()));
  }
  // 404 heißt: Kind oder Gruppe ist schon weg, etwa weil die Antwort beim ersten Versuch verloren ging.
  const wegOderSchonWeg = aktion => aktion().catch(e => { if (e.status === 404) return {}; throw e; });

  function loescheKind(k) {
    rueckfrage(`${k.nickname} löschen?`,
      ['Ergebnisse, Lernstand und Herausforderungen dieses Kindes in der Gruppe werden gelöscht. Das lässt sich nicht rückgängig machen. Der Spielstand auf dem Gerät bleibt.'],
      () => wegOderSchonWeg(() => hole('DELETE', `/api/admin/players/${encodeURIComponent(k.id)}?group=${encodeURIComponent(S.code)}`)),
      () => { melde(`${k.nickname} ist gelöscht.`); ladeAlles(); },
      knopf('Zurück', () => zeigeKind(k)));
  }
  function loescheTag() {
    const tag = S.tag, wann = K.kurz(tag);
    rueckfrage('Ergebnisse löschen?', [`Alle Blitz-Runden der Gruppe vom ${wann} werden gelöscht. Das lässt sich nicht rückgängig machen.`],
      () => hole('DELETE', `${pfad('scores')}?date=${tag}`),
      ({ deleted: n }) => { melde(n ? `${K.anzahl(n, 'Ergebnis', 'Ergebnisse')} vom ${wann} ${n === 1 ? 'ist' : 'sind'} gelöscht.` : `Am ${wann} gab es keine Ergebnisse.`); ladeAlles(); });
  }
  function loescheGruppe() {
    const n = Q.daten('kinder') ? kinder().length : null, titel = name();
    const wer = { 0: 'Es ist kein Kind dabei.', 1: 'Das eine Kind und seine Ergebnisse werden gelöscht.' }[n] || `Alle ${n === null ? '' : `${n} `}Kinder und ihre Ergebnisse werden gelöscht.`;
    dialog(`${titel} löschen?`, V.formular({}, [h('p', null, `${wer} Das lässt sich nicht rückgängig machen.`), h('p', null, 'Kinder, die nur über diese Gruppe angemeldet sind, verlieren auch ihre Freunde.'), V.feld(`Tippe zur Bestätigung ${S.code}`, { name: 'code' })],
      h('div', { class: 'knoepfe' }, h('button', { class: 'k rot voll' }, 'Gruppe löschen'), abbrechen()),
      async ({ code }, sage) => {
        if (code.trim().toUpperCase() !== S.code) return sage('Der Code stimmt nicht.');
        await wegOderSchonWeg(() => hole('DELETE', pfad('group')));
        if (S.oben) return void location.assign(S.oben.ziel);
        V.abmelden();
        melde(`${titel} ist gelöscht.`);
      }));
  }

  V.start({
    anmelden: abgelaufen => ({
      titel: 'Ich betreue eine Gruppe', knopfText: 'Gruppe öffnen', pfad: '/api/admin/anmelden', falsch: 'Der Code oder die PIN stimmt nicht.',
      felder: [V.feld('Gruppen-Code', { name: 'code', value: (abgelaufen && S?.code) || wunschCode() || null }), V.pinFeld('Admin-PIN, 4 Ziffern', 'pin', { type: 'password' })],
      hinweis: 'Code und PIN hast du bekommen, als die Gruppe angelegt wurde. Nach 5 falschen PINs ist die Anmeldung 15 Minuten gesperrt.',
      pruefe: ({ code, pin }) => (code.trim() && /^\d{4}$/.test(pin) ? null : 'Bitte Code und PIN mit 4 Ziffern eingeben.'),
      anfrage: async ({ code, pin }) => ({ groupCode: code.trim().toUpperCase(), pinHash: await V.sha256(pin) }),
    }),
    merke: ({ anmeldung, code, name: gruppe }) => {
      history.replaceState(null, '', location.pathname); // sonst zeigte die Adresse beim Neuladen vielleicht auf eine andere Gruppe
      return { art: 'gruppe', anmeldung, code, name: gruppe };
    },
    // Die Adresse darf nie eine andere Gruppe nennen, als die Seite zeigt.
    passt: a => (V.oben?.passt(a) ? !!wunschCode() : a.art === 'gruppe' && (!wunschCode() || wunschCode() === a.code)),
    zeige,
  });
})();
